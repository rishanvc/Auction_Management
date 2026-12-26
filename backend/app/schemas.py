from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, field_validator

Money = Annotated[int, Field(ge=0, le=1_000_000_000_000)]


class Body(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)


class LoginIn(BaseModel):
    password: str = Field(max_length=200)


class ManagerLoginIn(BaseModel):
    team_id: int
    password: str = Field(max_length=200)


class PasswordIn(BaseModel):
    password: str = Field(min_length=6, max_length=200)


class PlayerIn(Body):
    name: str = Field(min_length=1, max_length=80)
    position: str = Field(default="", max_length=40)
    club: str = Field(default="", max_length=80)
    nationality: str = Field(default="", max_length=60)
    age: int | None = Field(default=None, ge=1, le=100)
    base_price: Money = 0
    notes: str = Field(default="", max_length=500)
    photo_url: str = Field(default="", max_length=1000)

    @field_validator("photo_url")
    @classmethod
    def check_photo_url(cls, value: str) -> str:
        if value and not value.startswith(("https://", "http://", "/api/photos/")):
            raise ValueError("must start with https://")
        return value


class TeamIn(Body):
    name: str = Field(min_length=1, max_length=60)
    manager: str = Field(min_length=1, max_length=60)
    color: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    budget: Money | None = None


class SettingsIn(Body):
    title: str = Field(min_length=1, max_length=80)
    currency: str = Field(default="", max_length=8)


class ShowIn(BaseModel):
    player_id: int | None


class NextIn(BaseModel):
    random: bool = False


class SellIn(BaseModel):
    player_id: int
    team_id: int
    price: Money


class UnsoldIn(BaseModel):
    player_id: int
