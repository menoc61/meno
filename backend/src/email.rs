use serde_json::json;

pub enum EmailTemplate<'a> {
    Welcome,
    PasswordReset { reset_url: &'a str },
    CreditPurchase { pack_name: &'a str, credits: i64 },
    LicenseActivated { device_name: &'a str },
}

pub async fn send_template_email(http: reqwest::Client, to: String, template: EmailTemplate<'_>) {
    let (subject, title, body_html) = match template {
        EmailTemplate::Welcome => (
            "Welcome to Meno — A new look. Still you.",
            "Welcome to Meno.",
            "<p style=\"margin:0 0 16px;color:#c2d9fd;line-height:1.6\">Your MenoCorp studio account is ready. Start with a free local camera preview, or add credits when you want to explore MenoSwap 1.0 in the cloud.</p>".to_string(),
        ),
        EmailTemplate::PasswordReset { reset_url } => (
            "Reset your Meno password",
            "Password reset requested.",
            format!("<p style=\"margin:0 0 16px;color:#c2d9fd;line-height:1.6\">We received a request to reset your Meno password. Use the link below to continue:</p><p style=\"margin:0 0 16px\"><a href=\"{reset_url}\" style=\"display:inline-block;padding:12px 20px;background:#005eff;color:#fff;text-decoration:none;border-radius:6px\">Reset password</a></p>"),
        ),
        EmailTemplate::CreditPurchase { pack_name, credits } => (
            "Your Meno credits are ready",
            "Credits added to your studio.",
            format!("<p style=\"margin:0 0 16px;color:#c2d9fd;line-height:1.6\">Your <strong>{pack_name}</strong> pack ({credits} credits) has been added to your Meno account, and your Studio licence is active.</p>"),
        ),
        EmailTemplate::LicenseActivated { device_name } => (
            "New Studio device activated",
            "Device activated.",
            format!("<p style=\"margin:0 0 16px;color:#c2d9fd;line-height:1.6\">Your Studio licence was activated on <strong>{device_name}</strong>. You can manage your devices anytime in Meno Account settings.</p>"),
        ),
    };

    let html = format!(
        "<div style=\"font-family:Arial,sans-serif;background:#00091f;color:#f3f4ef;padding:32px;border-radius:12px\"><h1 style=\"margin:0 0 12px;font-size:24px;color:#ffffff\">{title}</h1>{body_html}<p style=\"margin:0;color:#8da9d4;font-size:12px\">MenoCorp · Smarter. Together.</p></div>"
    );

    let api_key = std::env::var("RESEND_API_KEY")
        .ok()
        .filter(|v| !v.trim().is_empty())
        .or_else(|| {
            std::env::var("SMTP_PASS")
                .ok()
                .filter(|v| !v.trim().is_empty())
        });

    let Some(api_key) = api_key else {
        eprintln!("Email [{subject}] skipped for {to} (RESEND_API_KEY / SMTP_PASS not configured)");
        return;
    };

    let from =
        std::env::var("MENO_EMAIL_FROM").unwrap_or_else(|_| "Meno <welcome@menocorp.com>".into());
    let payload = json!({
        "from": from,
        "to": [to],
        "subject": subject,
        "html": html,
    });

    if let Err(err) = http
        .post("https://api.resend.com/emails")
        .bearer_auth(api_key)
        .json(&payload)
        .send()
        .await
    {
        eprintln!("Failed to send email [{subject}] to {to}: {err}");
    }
}
