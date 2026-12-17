import os

from dotenv import load_dotenv
from mongoengine import connect
from pymongo import MongoClient

load_dotenv()

DB_URI = os.getenv("DB_URI")
if not DB_URI:
    raise RuntimeError("DB_URI is not set (check your .env)")

DB_NAME = "Liquidity"

client = MongoClient(
    DB_URI,
    uuidRepresentation="standard"
)

db = client[DB_NAME]

connect(
    db=DB_NAME,
    host=DB_URI,
    alias="default",
    uuidRepresentation="standard"
)

def get_db():
    return db

def get_collection(name):
    return db[name]
