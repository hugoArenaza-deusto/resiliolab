from contracts import Scenario


def weather_example():
    nodes = []
    for index, (kind, label, ms) in enumerate(
        [
            ("generator", "Clientes", 1),
            ("gateway", "Gateway", 1),
            ("service", "Weather", 80),
            ("database", "Base de datos", 12),
        ]
    ):
        nodes.append(
            {
                "id": kind,
                "kind": kind,
                "label": label,
                "serviceMs": ms,
                "position": {"x": index * 200, "y": 80},
            }
        )
    edges = [
        {"id": f"{a}-{b}", "source": a, "target": b, "kind": "dependency" if b == "database" else "route"}
        for a, b in [("generator", "gateway"), ("gateway", "service"), ("service", "database")]
    ]
    return Scenario(name="Weather under stress", topology={"nodes": nodes, "edges": edges})
