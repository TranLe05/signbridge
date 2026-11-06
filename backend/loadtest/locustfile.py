import itertools, os, random
from locust import HttpUser, task, between
from locust.exception import StopUser

API = "/api/v1"
N_USERS = int(os.getenv("N_USERS", "500"))
_counter = itertools.count(1)
TEXTS = ["xin chào", "cảm ơn bạn", "tôi muốn học ký hiệu", "chúc mừng năm mới"]


class AppUser(HttpUser):
    wait_time = between(1, 4)

    def on_start(self):
        idx = (next(_counter) - 1) % N_USERS + 1
        r = self.client.post(f"{API}/auth/login", name="auth/login",
                             json={"email": f"loadtest{idx:04d}@example.com",
                                   "password": "Loadtest12345"})
        if r.status_code != 200:
            raise StopUser()
        self.h = {"Authorization": f"Bearer {r.json()['data']['accessToken']}"}
        items = self.client.get(f"{API}/signs", params={"pageSize": 50},
                                name="signs?list").json()["data"]["items"]
        self.sign_ids = [s["id"] for s in items]

    @task(10)
    def browse(self):
        q = random.choice(["", "xin", "cam", "chao"])
        self.client.get(f"{API}/signs", params={"q": q, "pageSize": 20}, name="signs?search")

    @task(6)
    def detail(self):
        if self.sign_ids:
            self.client.get(f"{API}/signs/{random.choice(self.sign_ids)}", name="signs/{id}")

    @task(5)
    def text_to_sign(self):
        self.client.post(f"{API}/text-to-sign/sequence", json={"text": random.choice(TEXTS)},
                         name="text-to-sign")

    @task(4)
    def learn(self):
        r = self.client.get(f"{API}/learning/deck", params={"limit": 5}, headers=self.h,
                            name="learning/deck")
        if r.status_code == 200:
            for q in r.json()["data"][:2]:
                self.client.post(f"{API}/learning/answers", headers=self.h, name="learning/answers",
                                 json={"signId": q["signId"],
                                       "selectedSignId": q["options"][0]["signId"]})

    @task(2)
    def wallet(self):
        self.client.get(f"{API}/rewards/balance", headers=self.h, name="rewards/balance")
        self.client.get(f"{API}/me/entitlements", headers=self.h, name="me/entitlements")

    @task(1)
    def history(self):
        self.client.get(f"{API}/contributions", headers=self.h, name="contributions")
        self.client.get(f"{API}/payment/plans", name="payment/plans")