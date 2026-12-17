from mongoengine import (
    Document,
    StringField,
    DateTimeField,
    DictField,
    EmailField
)
from datetime import datetime, timezone


class Business(Document):
    BUSINESS_TYPES = ("D2C", "SUBSCRIPTION")

    name = StringField(required=True, max_length=150)
    email = EmailField(required=True, unique=True)

    business_type = StringField(
        required=True,
        choices=BUSINESS_TYPES
    )

    industry = StringField(max_length=100)
    currency = StringField(default="INR", max_length=3)

    meta = {
        "collection": "businesses",
        "indexes": ["email", "business_type"]
    }
