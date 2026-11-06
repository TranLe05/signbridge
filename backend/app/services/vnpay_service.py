import hashlib, hmac, urllib.parse
from datetime import datetime, timedelta, timezone
from app.core.config import settings

def _build_query(params: dict) -> str:
    items = sorted((k, str(v)) for k, v in params.items() if v not in ("", None))
    # quote_plus: dấu cách -> "+", khớp với cách VNPay tự tính chữ ký
    return urllib.parse.urlencode(items, quote_via=urllib.parse.quote_plus)

def _sign(query: str) -> str:
    secret = str(settings.VNPAY_HASH_SECRET).strip()
    return hmac.new(secret.encode(), query.encode(), hashlib.sha512).hexdigest()

def get_vnpay_url(order_id: str, amount: int, ip_addr: str, info: str) -> str:
    vn_time = datetime.now(timezone.utc) + timedelta(hours=7)
    params = {
        "vnp_Version": "2.1.0",
        "vnp_Command": "pay",
        "vnp_TmnCode": str(settings.VNPAY_TMN_CODE).strip(),
        "vnp_Amount": str(int(amount) * 100),
        "vnp_CreateDate": vn_time.strftime("%Y%m%d%H%M%S"),
        "vnp_ExpireDate": (vn_time + timedelta(minutes=15)).strftime("%Y%m%d%H%M%S"),
        "vnp_CurrCode": "VND",
        "vnp_IpAddr": ip_addr,
        "vnp_Locale": "vn",
        "vnp_OrderInfo": info,
        "vnp_OrderType": "other",
        "vnp_ReturnUrl": str(settings.VNPAY_RETURN_URL).strip(),
        "vnp_TxnRef": order_id,
    }
    query = _build_query(params)
    return f"{settings.VNPAY_PAYMENT_URL}?{query}&vnp_SecureHash={_sign(query)}"

def verify_vnpay_ipn(params: dict) -> bool:
    secure_hash = params.pop("vnp_SecureHash", None)
    params.pop("vnp_SecureHashType", None)
    data = {k: v for k, v in params.items() if k.startswith("vnp_")}
    return hmac.compare_digest(_sign(_build_query(data)), secure_hash or "")