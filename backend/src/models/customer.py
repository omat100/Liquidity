from mongoengine import (
    Document,
    StringField,
    DateTimeField,
    ReferenceField,
    ListField,
    DictField,
    EmailField
)
from datetime import datetime, timezone


class Customer(Document):
    STATUS_CHOICES = (
        "ACTIVE",
        "INACTIVE",
        "CHURNED"
    )

    business_id = ReferenceField(
        "Business",
        required=True,
        reverse_delete_rule=2
    )

    name = StringField(required=True, max_length=120)
    email = EmailField()
    phone = StringField(max_length=20)

    acquisition_channel_id = StringField()
    acquisition_campaign_id = StringField()

    status = StringField(
        choices=STATUS_CHOICES,
        default="ACTIVE"
    )

    acquired_at = DateTimeField()

    segment_ids = ListField(StringField())

    metadata = DictField(default=dict)

    created_at = DateTimeField(
        default=lambda: datetime.now(timezone.utc)
    )

    updated_at = DateTimeField(
        default=lambda: datetime.now(timezone.utc)
    )

    meta = {
        "collection": "customers",
        "indexes": [
            "business_id",
            ("business_id", "email"),
            ("business_id", "status"),
            "acquisition_channel_id"
        ]
    }
