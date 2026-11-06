from dataclasses import dataclass

from app.core.config import settings


@dataclass(frozen=True)
class Plan:
    id: str
    kind: str                 # "individual" | "organization"
    label: str
    amount: int               # VND
    days: int
    seat_limit: int | None    # None = determined by contract
    self_serve: bool          # False = manual/sales checkout only


def get_plans() -> dict[str, Plan]:
    return {
        "pro_1m": Plan("pro_1m", "individual", "Pro 1 Month",
                       settings.PRO_PRICE_VND, settings.PRO_DAYS, None, True),
        "b2b_pilot": Plan("b2b_pilot", "organization", "B2B Pilot Plan",
                          settings.B2B_PILOT_PRICE_VND, settings.B2B_PILOT_DAYS,
                          settings.B2B_PILOT_SEATS, True),
        "b2b_annual": Plan("b2b_annual", "organization", "Annual Training Contract",
                           settings.B2B_ANNUAL_PRICE_VND, 365, None, False),
    }