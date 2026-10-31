from datetime import datetime

from fastapi import APIRouter, Depends, Request
from app.core.envelope import success
from app.api.deps import get_current_user, client_info
from app.services.vnpay_service import get_vnpay_url

router = APIRouter(prefix="/payment", tags=["payment"])

@router.post("/create")
def create_payment_url(amount: int, request: Request, current_user = Depends(get_current_user)):
    user_agent, ip = client_info(request)
    order_id = f"ORDER_{str(current_user.id)[:8]}_{int(datetime.now().timestamp())}"
    
    payment_url = get_vnpay_url(
        order_id=order_id,
        amount=amount,
        ip_addr=ip or "127.0.0.1",
        info=f"Payment for order {order_id}"
    )
    return success({"paymentUrl": payment_url})

@router.get("/ipn")
def vnpay_ipn(request: Request):
    params = dict(request.query_params)
    secure_hash = params.pop("vnp_SecureHash", None)
    return {"RspCode": "00", "Message": "Confirm Success"}