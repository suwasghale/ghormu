from uuid import uuid4


def balance_cash(client, event_path):
    url = event_path + "cash-counts/"
    for group in client.get(url).json()["collectors"]:
        assert (
            client.post(
                url,
                {
                    "request_id": str(uuid4()),
                    "collector": group["collector"],
                    "previous": 0,
                    "basis": group["basis"],
                    "loose": group["expected"],
                    "denominations": {},
                },
                format="json",
            ).status_code
            == 200
        )
