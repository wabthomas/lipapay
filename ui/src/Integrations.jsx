import {useEffect, useState} from "react";
import {Cloud, KeyRound, MessageCircle, Smartphone} from "lucide-react";

const PROVIDERS = [
  {
    key: "whatsapp",
    name: "WhatsApp",
    icon: MessageCircle,
    subtitle: "WhatsApp Business Cloud API (Meta) for OTP codes and customer notifications.",
    fields: [
      ["phone_number_id", "Phone Number ID", "e.g. 123456789012345"],
      ["business_account_id", "Business Account ID (WABA)", "e.g. 987654321098765"],
      ["webhook_url", "Webhook URL (optional)", "https://your-domain/webhooks/whatsapp"],
    ],
    secrets: [
      ["access_token", "Access Token", "Permanent Meta Graph API token"],
      ["verify_token", "Webhook Verify Token", "Token used to verify webhook setup"],
      ["app_secret", "App Secret", "Meta app secret for signature checks"],
    ],
  },
  {
    key: "pawapay",
    name: "PawaPay",
    icon: Smartphone,
    subtitle: "Mobile money deposits and payouts across M-Pesa, Airtel Money, and Orange Money.",
    modes: [["sandbox", "Sandbox"], ["live", "Live"]],
    fields: [
      ["base_url", "API Base URL (optional)", "https://api.sandbox.pawapay.io"],
      ["webhook_url", "Callback / Webhook URL (optional)", "https://your-domain/webhooks/pawapay"],
    ],
    secrets: [
      ["api_token", "API Token", "Bearer token from PawaPay dashboard"],
      ["webhook_secret", "Webhook Signing Secret", "Secret to verify callback signatures"],
    ],
  },
  {
    key: "google_cloud",
    name: "Google Cloud",
    icon: Cloud,
    subtitle: "Cloud APIs for maps, OCR/KYC verification, translation, and messaging.",
    fields: [
      ["project_id", "Project ID", "e.g. lipapay-prod-12345"],
      ["region", "Default Region", "e.g. europe-west1"],
      ["service_account_email", "Service Account Email (optional)", "name@project.iam.gserviceaccount.com"],
    ],
    secrets: [
      ["api_key", "API Key", "Google Cloud API key"],
      ["service_account_key", "Service Account JSON / Private Key", "Paste key JSON or private key"],
    ],
  },
];

function formatUpdated(ts) {
  if (!ts) return "";
  return new Date(ts * 1000).toLocaleString("en-GB", {day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"});
}

function IntegrationCard({spec, saved, run}) {
  const Icon = spec.icon;
  const initFields = () => Object.fromEntries(spec.fields.map(([k]) => [k, saved?.fields?.[k] || ""]));
  const initSecrets = () => Object.fromEntries(spec.secrets.map(([k]) => [k, ""]));

  const [enabled, setEnabled] = useState(Boolean(saved?.enabled));
  const [mode, setMode] = useState(saved?.mode || spec.modes?.[0]?.[0] || "");
  const [fields, setFields] = useState(initFields);
  const [secrets, setSecrets] = useState(initSecrets);
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    setEnabled(Boolean(saved?.enabled));
    setMode(saved?.mode || spec.modes?.[0]?.[0] || "");
    setFields(initFields());
    setSecrets(initSecrets());
  }, [saved?.updated, saved?.enabled, saved?.configured, saved?.mode]);

  const statusText = saved?.enabled ? (saved?.configured ? "active" : "pending") : (saved?.configured ? "configured" : "not set");
  const statusTone = saved?.enabled && saved?.configured ? "ok" : saved?.configured ? "wait" : "";

  const save = async e => {
    e?.preventDefault();
    setBusy(true);
    const body = {provider: spec.key, enabled, fields, secrets};
    if (spec.modes) body.mode = mode;
    const out = await run.ask("integration_save", body);
    if (out) setSecrets(initSecrets());
    setBusy(false);
  };

  const clear = async () => {
    if (!armed) return setArmed(true);
    setArmed(false);
    setBusy(true);
    const out = await run.ask("integration_clear", {provider: spec.key});
    if (out) {
      setEnabled(false);
      setFields(Object.fromEntries(spec.fields.map(([k]) => [k, ""])));
      setSecrets(initSecrets());
    }
    setBusy(false);
  };

  return (
    <div className="card apiCard" data-integration={spec.key}>
      <div className="apiHead">
        <div className="apiIcon"><Icon size={18} /></div>
        <div className="apiTitle">
          <h3>{spec.name}</h3>
          <p className="sub">{spec.subtitle}</p>
        </div>
        <span className={"state " + statusTone}>{statusText}</span>
      </div>

      <div className="service">
        <span>Enable {spec.name}<small>{enabled ? "Marked active in settings" : "Disabled until switched on"}</small></span>
        <button type="button" role="switch" className="switch" aria-checked={enabled}
          aria-label={`Enable ${spec.name}`} data-toggle-integration={spec.key}
          onClick={() => setEnabled(v => !v)} />
      </div>

      <form className="afields apiFields" onSubmit={save}>
        {spec.modes && (
          <label>
            <span>Environment</span>
            <select name="mode" value={mode} onChange={e => setMode(e.target.value)}>
              {spec.modes.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </select>
          </label>
        )}

        {spec.fields.map(([k, label, placeholder]) => (
          <label key={k}>
            <span>{label}</span>
            <input name={k} type="text" value={fields[k]} placeholder={placeholder}
              onChange={e => setFields({...fields, [k]: e.target.value})} />
          </label>
        ))}

        {spec.secrets.map(([k, label, placeholder]) => {
          const info = saved?.secrets?.[k];
          return (
            <label key={k}>
              <span className="apiSecretLabel">
                <KeyRound size={12} /> {label}
                {info?.configured && <em className="apiSaved">Saved {info.preview}</em>}
              </span>
              {k === "service_account_key" ? (
                <textarea name={k} rows={2} value={secrets[k]}
                  placeholder={info?.configured ? "Leave blank to keep saved key" : placeholder}
                  onChange={e => setSecrets({...secrets, [k]: e.target.value})} />
              ) : (
                <input name={k} type="password" autoComplete="new-password" value={secrets[k]}
                  placeholder={info?.configured ? "Leave blank to keep saved key" : placeholder}
                  onChange={e => setSecrets({...secrets, [k]: e.target.value})} />
              )}
            </label>
          );
        })}

        <div className="acts apiActs">
          <button type="submit" className="mini solid" disabled={busy} data-save-integration={spec.key}>
            {busy ? "Saving..." : `Save ${spec.name}`}
          </button>
          {saved?.configured && (
            <button type="button" className={"mini danger" + (armed ? " armed" : "")}
              disabled={busy} onBlur={() => setArmed(false)} onClick={clear}
              data-clear-integration={spec.key}>
              {armed ? "Tap again to clear" : "Clear keys"}
            </button>
          )}
        </div>
      </form>
      {saved?.updated && <p className="sub apiMeta">Last updated: {formatUpdated(saved.updated)}</p>}
    </div>
  );
}

export default function Integrations({integrations, run}) {
  return (
    <div className="apiSection" id="api-integrations">
      <div className="apiIntro">
        <h3>API integrations</h3>
        <p className="sub">
          Owner only. Store credentials for WhatsApp, PawaPay, and Google Cloud. Saved keys are masked and never shown again in full.
          Live provider requests are not wired yet in this demo server.
        </p>
      </div>
      <div className="apiGrid">
        {PROVIDERS.map(spec => (
          <IntegrationCard key={spec.key} spec={spec} saved={integrations?.[spec.key]} run={run} />
        ))}
      </div>
    </div>
  );
}
