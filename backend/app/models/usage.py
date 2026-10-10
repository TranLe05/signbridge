from sqlalchemy import BigInteger, Column, Date, String

from app.db.database import Base


class UsageDaily(Base):
    __tablename__ = "usage_daily"

    day = Column(Date, primary_key=True)
    metric = Column(String(50), primary_key=True)   # upload_bytes | upload_objects | api_requests
    value = Column(BigInteger, nullable=False, default=0)