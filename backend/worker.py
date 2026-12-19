import argparse
import asyncio
import os
from typing import Any, Optional, Sequence

try:
    from celery import Celery
except ImportError:  # pragma: no cover
    Celery = None  # type: ignore[assignment,misc]

from app.services.ai_service import AIService
from app.services.rabbitmq_consumer import RabbitMQConsumer

# Configure Celery to use Redis when celery is installed
redis_url = os.getenv("REDIS_URL", "redis://localhost:6379/0")

if Celery is not None:
    celery_app: Any = Celery(
        "beeyield_worker",
        broker=redis_url,
        backend=redis_url,
    )

    celery_app.conf.update(
        task_serializer="json",
        accept_content=["json"],
        result_serializer="json",
        timezone="Africa/Nairobi",
        enable_utc=True,
    )

    @celery_app.task(name="shop.generate_insight", bind=True, max_retries=3)
    def task_generate_shop_insight(self, user_profile: dict, product_id: str, product_name: str):
        """
        Background task to generate shop insights.
        Prioritized for speed (sales critical).
        """
        try:
            loop = asyncio.get_event_loop()
            if loop.is_closed():
                loop = asyncio.new_event_loop()
                asyncio.set_event_loop(loop)

            result = loop.run_until_complete(
                AIService.generate_shop_insight(user_profile, product_id, product_name)
            )
            return result
        except Exception as e:
            self.retry(exc=e, countdown=1)

    @celery_app.task(name="pollination.calculate_roi", bind=True)
    def task_calculate_roi(self, acres: float, crop: str):
        """
        Background task for Pollination FOMO calculations.
        """
        try:
            loop = asyncio.get_event_loop()
            if loop.is_closed():
                loop = asyncio.new_event_loop()
                asyncio.set_event_loop(loop)

            result = loop.run_until_complete(
                AIService.calculate_pollination_roi(acres, crop)
            )
            return result
        except Exception as e:
            self.retry(exc=e, countdown=2)
else:
    celery_app = None


async def run_rabbitmq_worker(
    *,
    role: str = "all",
    rabbitmq_url: Optional[str] = None,
    prefetch_count: int = 4,
) -> None:
    """Start the CEBA v2 RabbitMQ consumer (`InboundWorker` + `ProactiveWorker`)."""
    consumer = RabbitMQConsumer(
        rabbitmq_url=rabbitmq_url,
        role=role,
        prefetch_count=prefetch_count,
    )
    await consumer.run_forever()


def main(argv: Optional[Sequence[str]] = None) -> None:
    parser = argparse.ArgumentParser(description="BeeYield Background Worker")
    parser.add_argument(
        "--role",
        default=os.getenv("CEBA_WORKER_ROLE", "all"),
        help="RabbitMQ consumer role (all, media, proactive, inbound, legacy).",
    )
    parser.add_argument(
        "--prefetch",
        type=int,
        default=int(os.getenv("RABBITMQ_PREFETCH", "4")),
        help="AMQP prefetch count.",
    )
    args = parser.parse_args(argv)
    asyncio.run(run_rabbitmq_worker(role=args.role, prefetch_count=args.prefetch))


if __name__ == "__main__":
    main()
