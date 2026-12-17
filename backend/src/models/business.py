from datetime import datetime, timezone

from bson import ObjectId
from mongoengine import DateTimeField, DictField, Document, EmailField, StringField, ObjectIdField

BUSINESS_TYPES = ("D2C", "SUBSCRIPTION")

class Business(Document):

    name = StringField(required=True, max_length=150)
    email = EmailField(required=True, unique=True)
    business_id = ObjectIdField(primary_key=True, db_field="_id", default=ObjectId)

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
