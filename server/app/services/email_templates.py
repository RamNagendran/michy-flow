"""HTML mails in the Michy look. Table layout and inline styles, because mail apps (Gmail,
Outlook) ignore most modern CSS. Each builder returns (subject, html, plain text)."""

from html import escape

from app.core.clock import today
from app.core.config import settings

_BRAND = "#D82E54"
_INK = "#17171A"
_TEXT = "#1F2329"
_MUTED = "#5B6270"
_FAINT = "#8A919E"
_BORDER = "#E8EAEE"
_BG = "#F5F6F8"
_SOFT = "#FDEEF2"
_FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
_APP = "Michy Group of Companies"


def _layout(preheader: str, body: str) -> str:
    """The shared frame: dark header with the wordmark, white card, footer."""
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>Michy Group of Companies</title>
</head>
<body style="margin:0;padding:0;background:{_BG};font-family:{_FONT};color:{_TEXT};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">{escape(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{_BG};">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"
 style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;
border:1px solid {_BORDER};">
<tr><td style="background:{_INK};padding:26px 36px;">
<div style="font-size:16px;font-weight:800;letter-spacing:0.14em;color:#ffffff;">
<span style="color:{_BRAND};">MICHY</span> GROUP OF COMPANIES</div>
<div style="font-size:12px;font-weight:600;color:rgba(255,255,255,0.55);margin-top:4px;">
Operations platform</div>
</td></tr>
<tr><td style="height:4px;background:{_BRAND};line-height:4px;font-size:0;">&nbsp;</td></tr>
<tr><td style="padding:36px 36px 32px;">
{body}
</td></tr>
<tr><td style="padding:20px 36px 28px;border-top:1px solid {_BORDER};">
<p style="margin:0;font-size:12px;line-height:1.6;color:{_FAINT};">
This is an automatic mail from Michy Group of Companies. Please do not reply to it.<br>
&copy; {today().year} Michy Group of Companies &middot;
Create a better future by minimizing waste</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>"""


def _greeting(name: str) -> str:
    first = name.strip().split(" ")[0] if name.strip() else ""
    return f"Hi {first}," if first else "Hi,"


def _where(organisation: str) -> str:
    """'Acme on Michy Group of Companies', or just the app's name when the organisation has it."""
    if organisation.strip().lower() == _APP.lower():
        return _APP
    return f"{organisation} on {_APP}"


def _code_mail(heading: str, intro: str, code: str, minutes: int, footnote: str) -> str:
    """Body of a code mail: heading, intro (already HTML-safe), the code, a footnote.
    The code is one piece of text, so a double-click or long press selects all of it; mail
    apps run no scripts, so a real copy button is not possible."""
    return f"""
<p style="margin:0 0 6px;font-size:13px;font-weight:800;letter-spacing:0.12em;color:{_BRAND};">
VERIFY YOUR EMAIL</p>
<h1 style="margin:0 0 18px;font-size:24px;line-height:1.3;font-weight:800;color:{_INK};">
{heading}</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:{_TEXT};">{intro}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"
 style="background:{_SOFT};border-radius:12px;">
<tr><td align="center" style="padding:26px 12px;">
<div style="display:inline-block;padding:14px 18px 14px 28px;background:#ffffff;
border:1.5px solid {_BORDER};border-radius:12px;font-size:34px;line-height:1.2;font-weight:800;
letter-spacing:10px;color:{_INK};font-family:Menlo,Consolas,'Courier New',monospace;
-webkit-user-select:all;user-select:all;">{code}</div>
<p style="margin:14px 0 0;font-size:13px;color:{_MUTED};">
This code works for <strong style="color:{_TEXT};">{minutes} minutes</strong>.<br>
<span style="color:{_FAINT};">Double-click or long press the code to copy it.</span></p>
</td></tr>
</table>
<p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:{_MUTED};">{footnote}</p>"""


def signup_otp(name: str, code: str, minutes: int) -> tuple[str, str, str]:
    subject = f"{code} is your Michy Group of Companies sign-up code"
    body = _code_mail(
        "Your sign-up code",
        f"{escape(_greeting(name))}<br>"
        "Enter this code on the sign-up page to create your Michy Group of Companies account.",
        code,
        minutes,
        "Do not share this code with anyone. "
        "Michy Group of Companies staff will never ask for it.<br>"
        "If you did not try to sign up, you can ignore this mail.",
    )
    text = (
        f"{_greeting(name)}\n\n"
        f"Your Michy Group of Companies sign-up code is: {code}\n\n"
        f"It works for {minutes} minutes. Do not share it with anyone.\n"
        "If you did not try to sign up, you can ignore this mail.\n\n"
        "This is an automatic mail. Please do not reply."
    )
    return subject, _layout(f"Your sign-up code is {code}", body), text


def member_otp(
    name: str, code: str, minutes: int, added_by: str, organisation: str
) -> tuple[str, str, str]:
    """The Super Admin is adding this person; they read the code back to the Super Admin."""
    subject = f"{code} is your Michy Group of Companies verification code"
    body = _code_mail(
        "Your verification code",
        f"{escape(_greeting(name))}<br>"
        f"<strong>{escape(added_by)}</strong> is adding you to "
        f"<strong>{escape(_where(organisation))}</strong>. "
        f"Tell this code to {escape(added_by)} to finish creating your account.",
        code,
        minutes,
        f"Share this code only with {escape(added_by)}.<br>"
        "If you do not know about this, you can ignore this mail. No account will be made.",
    )
    text = (
        f"{_greeting(name)}\n\n"
        f"{added_by} is adding you to {_where(organisation)}.\n"
        f"Tell this code to {added_by} to finish creating your account: {code}\n\n"
        f"It works for {minutes} minutes.\n"
        "If you do not know about this, you can ignore this mail. No account will be made.\n\n"
        "This is an automatic mail. Please do not reply."
    )
    return subject, _layout(f"Your verification code is {code}", body), text


def _login_url() -> str:
    return settings.FRONTEND_BASE_URL.rstrip("/") + "/login"


def _button(url: str) -> str:
    return f"""<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:12px;">
<tr><td style="border-radius:10px;background:{_BRAND};">
<a href="{escape(url)}" target="_blank"
 style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:700;color:#ffffff;
text-decoration:none;border-radius:10px;">Open Michy Group of Companies</a>
</td></tr>
</table>"""


def welcome(name: str, organisation: str) -> tuple[str, str, str]:
    subject = "Welcome to Michy Group of Companies"
    login_url = _login_url()
    steps = [
        ("Add your companies", "Each company gets its own purchases, production and sales."),
        ("Add your team", "Give managers and operators their own login and role."),
        ("Start entries", "Record purchases, production runs and sales every day."),
    ]
    rows = "".join(
        f"""<tr>
<td valign="top" style="padding:0 14px 16px 0;width:30px;">
<div style="width:28px;height:28px;line-height:28px;border-radius:14px;background:{_SOFT};
color:{_BRAND};font-size:13px;font-weight:800;text-align:center;">{i}</div></td>
<td valign="top" style="padding:0 0 16px;">
<div style="font-size:15px;font-weight:700;color:{_INK};">{title}</div>
<div style="font-size:13px;line-height:1.5;color:{_MUTED};margin-top:2px;">{detail}</div>
</td></tr>"""
        for i, (title, detail) in enumerate(steps, start=1)
    )
    body = f"""
<p style="margin:0 0 6px;font-size:13px;font-weight:800;letter-spacing:0.12em;color:{_BRAND};">
ACCOUNT READY</p>
<h1 style="margin:0 0 18px;font-size:24px;line-height:1.3;font-weight:800;color:{_INK};">
Welcome to Michy Group of Companies</h1>
<p style="margin:0 0 8px;font-size:15px;line-height:1.6;color:{_TEXT};">
{escape(_greeting(name))}<br>
Your organisation <strong>{escape(organisation)}</strong> is ready. You are its Super Admin,
so you can add companies, people and settings.</p>
<p style="margin:24px 0 14px;font-size:13px;font-weight:800;letter-spacing:0.08em;color:{_FAINT};">
NEXT STEPS</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">{rows}</table>
{_button(login_url)}
<p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:{_MUTED};">
Sign in with <strong style="color:{_TEXT};">this email address</strong> and the password you
just set.</p>"""
    text = (
        f"{_greeting(name)}\n\n"
        f"Your organisation {organisation} is ready on Michy Group of Companies. "
        "You are its Super Admin.\n\n"
        "Next steps:\n"
        + "".join(f"{i}. {t}: {d}\n" for i, (t, d) in enumerate(steps, start=1))
        + f"\nSign in here: {login_url}\n\n"
        "This is an automatic mail. Please do not reply."
    )
    return subject, _layout(f"{organisation} is ready. Here is how to start.", body), text


def welcome_member(
    name: str, organisation: str, added_by: str, temporary_password: str
) -> tuple[str, str, str]:
    """For a person the Super Admin added. The temporary password must be changed at first
    sign-in, so it is safe to send once to the address they just verified."""
    subject = f"Welcome to {_where(organisation)}"
    login_url = _login_url()
    body = f"""
<p style="margin:0 0 6px;font-size:13px;font-weight:800;letter-spacing:0.12em;color:{_BRAND};">
ACCOUNT READY</p>
<h1 style="margin:0 0 18px;font-size:24px;line-height:1.3;font-weight:800;color:{_INK};">
Welcome to Michy Group of Companies</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:{_TEXT};">
{escape(_greeting(name))}<br>
<strong>{escape(added_by)}</strong> has made your account in
<strong>{escape(organisation)}</strong>. Use these details to sign in.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"
 style="background:{_BG};border:1px solid {_BORDER};border-radius:12px;">
<tr><td style="padding:18px 22px 6px;">
<div style="font-size:12px;font-weight:800;letter-spacing:0.08em;color:{_FAINT};">EMAIL</div>
<div style="font-size:15px;font-weight:700;color:{_INK};margin-top:4px;">This email address</div>
</td></tr>
<tr><td style="padding:12px 22px 18px;">
<div style="font-size:12px;font-weight:800;letter-spacing:0.08em;color:{_FAINT};">
TEMPORARY PASSWORD</div>
<div style="font-size:18px;font-weight:800;color:{_INK};margin-top:4px;letter-spacing:0.06em;
font-family:Menlo,Consolas,monospace;">{escape(temporary_password)}</div>
</td></tr>
</table>
<div style="height:12px;line-height:12px;font-size:0;">&nbsp;</div>
{_button(login_url)}
<p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:{_MUTED};">
You will be asked to set your own password when you first sign in.<br>
Do not share this password with anyone.</p>"""
    text = (
        f"{_greeting(name)}\n\n"
        f"{added_by} has made your account in {_where(organisation)}.\n\n"
        "Email: this email address\n"
        f"Temporary password: {temporary_password}\n\n"
        f"Sign in here: {login_url}\n"
        "You will be asked to set your own password when you first sign in.\n\n"
        "This is an automatic mail. Please do not reply."
    )
    return subject, _layout(f"Your {organisation} account is ready.", body), text


def reset_otp(name: str, code: str, minutes: int) -> tuple[str, str, str]:
    """First of the two reset codes; the second comes by SMS to their mobile."""
    subject = f"{code} is your Michy Group of Companies password reset code"
    body = _code_mail(
        "Your password reset code",
        f"{escape(_greeting(name))}<br>"
        "Someone asked to reset your password. Enter this code, and the code sent by SMS to "
        "your mobile, on the reset page.",
        code,
        minutes,
        "Do not share this code with anyone. "
        "Michy Group of Companies staff will never ask for it.<br>"
        "If you did not ask for this, ignore this mail. Your password stays the same.",
    )
    text = (
        f"{_greeting(name)}\n\n"
        f"Your password reset code is: {code}\n"
        "Enter it, and the code sent by SMS to your mobile, on the reset page.\n\n"
        f"It works for {minutes} minutes. Do not share it with anyone.\n"
        "If you did not ask for this, ignore this mail. Your password stays the same.\n\n"
        "This is an automatic mail. Please do not reply."
    )
    return subject, _layout(f"Your password reset code is {code}", body), text


def password_changed(name: str) -> tuple[str, str, str]:
    """Sent after a reset, so the owner notices if it was not them."""
    subject = "Your Michy Group of Companies password was changed"
    login_url = _login_url()
    body = f"""
<p style="margin:0 0 6px;font-size:13px;font-weight:800;letter-spacing:0.12em;color:{_BRAND};">
SECURITY ALERT</p>
<h1 style="margin:0 0 18px;font-size:24px;line-height:1.3;font-weight:800;color:{_INK};">
Your password was changed</h1>
<p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:{_TEXT};">
{escape(_greeting(name))}<br>
Your password was just reset. You have been signed out on every device.</p>
{_button(login_url)}
<p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:{_MUTED};">
<strong style="color:{_TEXT};">Was this not you?</strong> Tell your Super Admin at once.
They can reset your password and check the activity log.</p>"""
    text = (
        f"{_greeting(name)}\n\n"
        "Your Michy Group of Companies password was just reset. "
        "You have been signed out on every device.\n\n"
        "Was this not you? Tell your Super Admin at once.\n\n"
        f"Sign in here: {login_url}\n\n"
        "This is an automatic mail. Please do not reply."
    )
    return subject, _layout("Your password was changed.", body), text
