import {useEffect, useRef, useState} from "react";
import {ShieldCheck, X} from "lucide-react";

export default function PasswordPrompt({request, onCancel, onConfirm}) {
  const [value, setValue] = useState("");
  const inputRef = useRef(null);
  const needsPassword = Boolean(request?.hasPassword);

  useEffect(() => {
    setValue("");
    setTimeout(() => inputRef.current?.focus(), 20);
  }, [request]);

  if (!request) return null;

  const submit = e => {
    e.preventDefault();
    if (!value.trim()) return;
    onConfirm(needsPassword ? {admin_password: value} : {admin_pin: value});
  };

  return (
    <div className="deskback" role="dialog" aria-modal="true" aria-labelledby="stepup-title" data-stepup-modal="">
      <div className="desk stepup">
        <header>
          <ShieldCheck size={22} />
          <div>
            <b id="stepup-title">Confirm crucial action</b>
            <span>{request.label}</span>
          </div>
          <button type="button" onClick={onCancel} aria-label="Cancel"><X size={16} /></button>
        </header>
        <form onSubmit={submit} className="stepupform">
          <p className="sub">
            {needsPassword
              ? "Enter your administrator password to authorize this action."
              : "Enter your 4-digit administrator PIN to authorize this action. You can set a separate password in System settings."}
          </p>
          <label>
            <span>{needsPassword ? "Administrator password" : "Administrator PIN"}</span>
            <input
              ref={inputRef}
              name={needsPassword ? "admin_password" : "admin_pin"}
              type="password"
              inputMode={needsPassword ? "text" : "numeric"}
              maxLength={needsPassword ? 64 : 4}
              autoComplete="current-password"
              placeholder={needsPassword ? "Enter admin password" : "4-digit PIN"}
              value={value}
              onChange={e => setValue(e.target.value)}
            />
          </label>
          <div className="deskbtns">
            <button type="submit" className="deskbtn solid" disabled={!value.trim()} data-stepup-confirm="">
              Confirm &amp; proceed
            </button>
            <button type="button" className="deskbtn" onClick={onCancel}>Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}
