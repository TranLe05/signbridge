import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import client_info, get_current_user
from app.core.envelope import success
from app.core.config import settings
from app.core.errors import AppError, ErrorCode, NotFoundError
from app.core.rate_limit import limit_payment
from app.core.security import now_utc
from app.db.database import get_db
from app.models.payment import PaymentTransaction
from app.models.user import User
from app.schemas.payment import CreatePaymentReq, PaymentCreateOut, PaymentStatusOut, PlanOut
from app.services.entitlements import extend_until
from app.services.vnpay_service import get_vnpay_url, verify_vnpay_ipn

router = APIRouter(prefix="/payment", tags=["payment"])

PLANS = {
    "pro_1m": {"amount": 50_000, "days": 30},
    "pro_3m": {"amount": 135_000, "days": 90},
}


def subscription_plans():
    return {f'{kind}_{cycle}': {'amount': getattr(settings, f'{kind.upper()}_{cycle.upper()}_PRICE'),
            'days': days, 'account_type': kind, 'billing_cycle': cycle}
            for kind in ('personal', 'business') for cycle, days in (('monthly', 30), ('yearly', 365))}


def sales_available(plan):
    return bool(settings.SUBSCRIPTION_SALES_ENABLED and plan['amount']
                and settings.VNPAY_TMN_CODE and settings.VNPAY_HASH_SECRET)


@router.get("/plans")
def list_plans():
    return success([PlanOut(id=k, **v, available=sales_available(v)) for k, v in subscription_plans().items()])


@router.post("/create", dependencies=[Depends(limit_payment)])
def create_payment_url(
    body: CreatePaymentReq,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    plan = subscription_plans().get(body.plan_id) or PLANS.get(body.plan_id)
    if plan is None:
        raise AppError(422, ErrorCode.VALIDATION_ERROR, "Invalid plan",
                       [{"field": "planId", "message": "Unknown plan"}])
    if not sales_available(plan):
        raise AppError(409, ErrorCode.CONFLICT, "Subscription sales are not configured")
    if plan.get("account_type") == "business" and not current_user.organization_name:
        raise AppError(422, ErrorCode.VALIDATION_ERROR, "Business purchase requires an organization name")
    _, ip = client_info(request)
    order_id = f"ORD{uuid.uuid4().hex[:20]}"
    db.add(PaymentTransaction(
        user_id=current_user.id, order_id=order_id, plan_id=body.plan_id,
        amount=plan["amount"], grant_days=plan["days"], status="pending",
    ))
    db.commit()
    url = get_vnpay_url(order_id, plan["amount"], ip or "127.0.0.1",
                        f"Thanh toan goi {body.plan_id} don {order_id}")
    return success(PaymentCreateOut(
        payment_url=url, order_id=order_id,
        expires_at=now_utc() + timedelta(minutes=15),
    ))


@router.get("/status/{order_id}")
def payment_status(
    order_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    txn = db.scalar(select(PaymentTransaction).where(
        PaymentTransaction.order_id == order_id,
        PaymentTransaction.user_id == current_user.id,
    ))
    if txn is None:
        raise NotFoundError("Order not found")
    return success(PaymentStatusOut(
        order_id=txn.order_id, status=txn.status, plan_id=txn.plan_id, amount=txn.amount,
        paid_at=txn.paid_at, paid_pro_until=current_user.paid_pro_until,
    ))


@router.get("/ipn")
def vnpay_ipn(request: Request, db: Session = Depends(get_db)):
    params = dict(request.query_params)
    if not settings.VNPAY_HASH_SECRET or not verify_vnpay_ipn(params.copy()):
        return {"RspCode": "97", "Message": "Invalid Signature"}
    try:
        amount = int(params.get("vnp_Amount", ""))
    except ValueError:
        return {"RspCode": "99", "Message": "Invalid request"}

    txn = db.scalar(
        select(PaymentTransaction)
        .where(PaymentTransaction.order_id == params.get("vnp_TxnRef"))
        .with_for_update()
    )
    if not txn:
        return {"RspCode": "01", "Message": "Order Not Found"}
    if txn.amount * 100 != amount:
        return {"RspCode": "04", "Message": "Invalid Amount"}
    if txn.status != "pending":
        return {"RspCode": "02", "Message": "Order already confirmed"}

    txn.vnp_transaction_no = params.get("vnp_TransactionNo")
    txn.vnp_response_code = params.get("vnp_ResponseCode")
    ok = params.get("vnp_ResponseCode") == "00" and params.get("vnp_TransactionStatus") == "00"
    if ok:
        txn.status, txn.paid_at = "success", now_utc()
        user = db.scalar(select(User).where(User.id == txn.user_id).with_for_update())
        user.paid_pro_until = extend_until(user.paid_pro_until, txn.grant_days)
        user.paid_plan_id = txn.plan_id
    else:
        txn.status = "failed"
    db.commit()
    return {"RspCode": "00", "Message": "Confirm Success"}
