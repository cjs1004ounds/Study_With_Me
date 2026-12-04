"""메일 보내기

- ses: AWS SES로 보낸다. 서버(EC2)에 붙인 IAM 역할의 권한으로 보내므로 키를 따로 넣지 않는다.
- console: 보내지 않고 로그에 남긴다. 개발과 테스트용. 보낸 메일은 outbox에도 쌓인다.
- disabled: 메일을 보낼 수 없다. 이메일 가입이 닫힌다.
"""

import logging
from dataclasses import dataclass
from functools import lru_cache

from .config import get_settings

logger = logging.getLogger(__name__)


class MailError(RuntimeError):
    pass


@dataclass
class Mail:
    to: str
    subject: str
    text: str


# console로 보낸 메일. 테스트에서 인증 코드를 꺼내 볼 때 쓴다.
outbox: list[Mail] = []


def mail_enabled() -> bool:
    return get_settings().mail_backend in ("ses", "console")


@lru_cache
def _ses_client():
    import boto3

    return boto3.client("sesv2", region_name=get_settings().ses_region)


def send_mail(to: str, subject: str, text: str) -> None:
    settings = get_settings()
    mail = Mail(to=to, subject=subject, text=text)
    if settings.mail_backend == "console":
        outbox.append(mail)
        # 개발할 때 인증 코드를 볼 수 있게 경고 단계로 남긴다. (기본 로그 설정에서 info는 보이지 않는다)
        logger.warning("메일(보내지 않음) to=%s subject=%s\n%s", to, subject, text)
        return
    if settings.mail_backend != "ses":
        raise MailError("메일을 보낼 수 없어요.")
    try:
        _ses_client().send_email(
            FromEmailAddress=settings.mail_from,
            Destination={"ToAddresses": [to]},
            Content={
                "Simple": {
                    "Subject": {"Data": subject, "Charset": "UTF-8"},
                    "Body": {"Text": {"Data": text, "Charset": "UTF-8"}},
                }
            },
        )
    except Exception as exc:  # noqa: BLE001  boto3 오류 종류가 많아서 한꺼번에 받는다.
        logger.warning("mail failed: %s", exc)
        raise MailError("인증 메일을 보내지 못했어요. 잠시 뒤에 다시 해 주세요.") from exc
