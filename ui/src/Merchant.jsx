import {useState} from "react";
import {
  ArrowRight, ArrowUpRight, Banknote, Building2, Check, ChevronRight, Clock,
  Copy, Download, FileText, Headphones, Link2, Monitor, Moon, Printer, QrCode,
  RefreshCw, RotateCcw, ShieldCheck, Store, Sun, TrendingDown, TrendingUp,
  Users, Wallet,
} from "lucide-react";
import {api, cents, offline, portalToken, usd} from "./lib.js";
import {themeMode, setTheme} from "./theme.js";
import {QrSvg} from "./QrCard.jsx";
import {Field, Form} from "./ui.jsx";
import {Act, Card, Info, State, Table, exportCsv, money, sum, when, words} from "./Admin.jsx";
import "./merchant.css";

const call = (path, body) => api(path, body, portalToken);
const link = page => "#" + (offline() ? "portal/" : "") + encodeURIComponent(page);
const payLink = code => offline() ? `LIPAPAY:${code}` : `${location.origin}/#r=${code}`;
const both = (d, f) => usd(d) + (f ? ` + ${f.toLocaleString("en-US")} CDF` : "");
const initials = name => String(name || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "?";
const relTime = s => {
  const sec = Math.max(0, Math.round(Date.now() / 1000 - s));
  if (sec < 60) return "just now";
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return `${Math.floor(sec / 86400)}d ago`;
};

const CHANNEL_LABEL = {qr: "QR & Code", link: "Payment link", invoice: "Invoice", request: "Request"};
const CHANNEL_COLORS = {qr: "#d71920", link: "#1d6fb8", invoice: "#168a45", request: "#6d28d9"};

function CopyPill({value, label, mono}) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard?.writeText(value).then(() => {
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }, () => {});
  return (
    <button type="button" className={"mCopyPill" + (mono ? " mono" : "")} onClick={copy} title={`Copy ${label || value}`}>
      <span>{label || value}</span>
      {copied ? <Check size={13} className="ok" /> : <Copy size={13} />}
    </button>
  );
}

export function MerchantBar({data, updatedAt, profile}) {
  const p = data?.profile;
  if (!p) return null;
  const active = p.status === "active" && !p.suspended;
  const unsettled = both(data.unsettled?.usd || 0, data.unsettled?.cdf || 0);
  return (
    <header className="mTopbar" data-merchant-topbar="">
      <div className="mTopbarLeft">
        <span className="mStoreBadge"><Store size={16} /></span>
        <div className="mStoreMeta">
          <div className="mStoreTitle">
            <b>{p.name}</b>
            <CopyPill value={p.code} label={p.code} mono />
            <span className={"mStatusDot " + (active ? "on" : "off")}>
              <i />{active ? "Active" : "Suspended"}
            </span>
          </div>
          <span className="mStoreSub">
            Merchant desk{updatedAt ? ` · Updated ${new Date(updatedAt * 1000).toLocaleTimeString([], {hour: "2-digit", minute: "2-digit"})}` : ""}
          </span>
        </div>
      </div>
      <div className="mTopbarRight">
        <a className="mBalanceChip" href={link("Settlements")} title="View unsettled balance & payouts">
          <Building2 size={14} />
          <span>Unsettled</span>
          <b>{unsettled}</b>
        </a>
        <a className="mQrChip" href={link("QR codes")}>
          <QrCode size={14} />
          <span>Counter QR</span>
        </a>
        {profile}
      </div>
    </header>
  );
}

function PayCodeCard({code, onClose}) {
  const [copied, setCopied] = useState(false);
  const url = payLink(code);
  const copy = () => navigator.clipboard?.writeText(url).then(() => {
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }, () => {});
  return (
    <div className="mPayCode" data-paycode={code}>
      <div className="mPayCodeQr"><QrSvg text={url} label={`QR code for ${code}`} /></div>
      <div className="mPayCodeMeta">
        <b>{code}</b>
        <p className="sub">Customer scans this QR with LIPAPay or enters the code.</p>
        <div className="acts">
          <button type="button" className="mini solid" onClick={copy}>
            {copied ? <><Check size={13} />Copied</> : <><Copy size={13} />Copy link</>}
          </button>
          {onClose && <button type="button" className="mini" onClick={onClose}>Close</button>}
        </div>
      </div>
    </div>
  );
}

function Overview({data, done}) {
  const [range, setRange] = useState(7);
  const [metric, setMetric] = useState("volume"); // "volume" | "count"
  const txs = data.txs || [];
  const reqs = data.requests || [];
  const profile = data.profile || {};
  const unsettled = data.unsettled || {usd: 0, cdf: 0};

  const ok = txs.filter(t => t.status === "succeeded");
  const bad = txs.filter(t => t.status === "failed" || t.status === "refunded");
  const dayStart = new Date().setHours(0, 0, 0, 0) / 1000;
  const yestStart = dayStart - 86400;
  const todayOk = ok.filter(t => t.created >= dayStart);
  const yestOk = ok.filter(t => t.created >= yestStart && t.created < dayStart);

  const todayUsd = todayOk.filter(t => t.currency === "USD").reduce((s, t) => s + t.amount, 0);
  const yestUsd = yestOk.filter(t => t.currency === "USD").reduce((s, t) => s + t.amount, 0);
  const deltaPct = yestUsd ? Math.round(100 * (todayUsd - yestUsd) / yestUsd) : null;
  const deltaChip = deltaPct === null
    ? <span className="dashDelta flat">{todayOk.length ? "Active today" : "No sales yet today"}</span>
    : <span className={`dashDelta ${deltaPct > 0 ? "up" : deltaPct < 0 ? "down" : "flat"}`}>
        {deltaPct > 0 ? <TrendingUp size={13} /> : deltaPct < 0 ? <TrendingDown size={13} /> : null}
        {deltaPct > 0 ? "+" : ""}{deltaPct}% <small>vs yesterday</small>
      </span>;

  const usdOk = ok.filter(t => t.currency === "USD");
  const avgUsd = usdOk.length ? Math.round(usdOk.reduce((s, t) => s + t.amount, 0) / usdOk.length) : 0;
  const openReqs = reqs.filter(r => r.status === "Open");
  const paidReqs = reqs.filter(r => r.status === "Paid");
  const custCount = new Set(ok.map(t => t.phone || t.customer)).size;
  const hasMoney = unsettled.usd > 0 || unsettled.cdf > 0;

  const statCards = [
    {
      label: "Today's collections",
      value: todayOk.length ? sum(todayOk) : "$0.00",
      sub: `${todayOk.length} paid transaction${todayOk.length === 1 ? "" : "s"}`,
      icon: Sun,
      chip: deltaChip,
      page: "Payments",
    },
    {
      label: "All collections",
      value: ok.length ? sum(ok) : "$0.00",
      sub: `${ok.length} paid · avg ${usd(avgUsd)}`,
      icon: Wallet,
      page: "Payments",
    },
    {
      label: "Awaiting settlement",
      value: both(unsettled.usd, unsettled.cdf),
      sub: data.waiting_settle ? "Payout requested · pending" : hasMoney ? "Ready for bank payout" : "Nothing to settle yet",
      icon: Building2,
      page: "Settlements",
    },
    {
      label: "Open links & invoices",
      value: String(openReqs.length),
      sub: `${paidReqs.length} paid · ${custCount} customer${custCount === 1 ? "" : "s"}`,
      icon: Link2,
      page: "Payment links",
    },
  ];

  // Activity chart buckets (7D / 30D / 12W)
  const buckets = (() => {
    const weekly = range === 84, span = weekly ? 7 * 86400 : 86400, n = weekly ? 12 : range;
    const now = Math.floor(Date.now() / 1000);
    const list = Array.from({length: n}, (_, i) => {
      const d = new Date((now - (n - 1 - i) * span) * 1000);
      return {
        label: weekly
          ? d.toLocaleDateString("en-GB", {day: "numeric", month: "short"})
          : range === 7
            ? d.toLocaleDateString("en-GB", {weekday: "short"})
            : String(d.getDate()),
        full: d.toLocaleDateString("en-GB", {weekday: "short", day: "numeric", month: "short"}),
        okCount: 0, failCount: 0, okVol: 0, failVol: 0,
      };
    });
    const put = (t, isOk) => {
      const i = n - 1 - Math.floor((now - t.created) / span);
      if (i < 0 || i >= n) return;
      if (isOk) { list[i].okCount++; list[i].okVol += t.currency === "USD" ? t.amount : 0; }
      else { list[i].failCount++; list[i].failVol += t.currency === "USD" ? t.amount : 0; }
    };
    ok.forEach(t => put(t, true));
    bad.forEach(t => put(t, false));
    return list;
  })();

  const valOf = (b, kind) => metric === "volume" ? (kind === "ok" ? b.okVol : b.failVol) : (kind === "ok" ? b.okCount : b.failCount);
  const maxBar = Math.max(1, ...buckets.map(b => valOf(b, "ok") + valOf(b, "fail")));
  const rangeOkCount = buckets.reduce((s, b) => s + b.okCount, 0);
  const rangeOkVol = buckets.reduce((s, b) => s + b.okVol, 0);
  const rangeFailCount = buckets.reduce((s, b) => s + b.failCount, 0);

  // Channel mix donut
  const channelCounts = {};
  ok.forEach(t => { const k = t.kind || "qr"; channelCounts[k] = (channelCounts[k] || 0) + 1; });
  const channelRows = Object.entries(channelCounts).sort((a, b) => b[1] - a[1]);
  const CIRC = 2 * Math.PI * 34;
  let off = 0;
  const donut = channelRows.map(([k, count]) => {
    const len = ok.length ? CIRC * count / ok.length : 0;
    const seg = {k, label: CHANNEL_LABEL[k] || words(k), count, len, off, color: CHANNEL_COLORS[k] || "#6e737a"};
    off += len;
    return seg;
  });

  const quickActions = [
    {label: "Show checkout QR", desc: `Code ${profile.code}`, page: "QR codes", icon: QrCode, primary: true},
    {label: "New payment link", desc: "Shareable checkout URL", page: "Payment links", icon: Link2},
    {label: "New invoice", desc: "Bill a customer", page: "Invoices", icon: FileText},
    {label: "Get paid out", desc: hasMoney ? `${both(unsettled.usd, unsettled.cdf)} ready` : "Request bank payout", page: "Settlements", icon: Building2},
  ];

  return (
    <div className="mDash" data-merchant-dashboard="">
      {(profile.suspended || profile.status !== "active") && (
        <div className="note bad" role="alert">
          <b>Account suspended:</b> This merchant cannot accept new payments right now. Contact support from the <a href={link("Support")}>Support</a> page.
        </div>
      )}

      <div className="dashStats">
        {statCards.map(s => (
          <a key={s.label} className="card dashStat" href={link(s.page)} data-stat={s.label}>
            <span className="dashIcon"><s.icon size={19} /></span>
            <span className="dashStatText">
              <span className="dashLabel">{s.label}</span>
              <b>{s.value}</b>
              <span className="dashSub">{s.sub}</span>
              {s.chip}
            </span>
          </a>
        ))}
      </div>

      <div className="dashMain">
        <div className="card dashChartCard">
          <div className="dashHead">
            <div>
              <h3>Collections activity</h3>
              <p className="sub">
                {usd(rangeOkVol)} across {rangeOkCount} paid{rangeFailCount ? ` · ${rangeFailCount} failed/refunded` : ""} · last {range === 84 ? "12 weeks" : `${range} days`}
              </p>
            </div>
            <div className="mChartControls">
              <div className="chips" role="group" aria-label="Chart metric">
                <button type="button" aria-pressed={metric === "volume"} onClick={() => setMetric("volume")}>Volume</button>
                <button type="button" aria-pressed={metric === "count"} onClick={() => setMetric("count")}>Count</button>
              </div>
              <div className="chips" role="group" aria-label="Chart period">
                {[[7, "7D"], [30, "30D"], [84, "12W"]].map(([n, l]) => (
                  <button key={n} type="button" data-range={n} aria-pressed={range === n} onClick={() => setRange(n)}>{l}</button>
                ))}
              </div>
            </div>
          </div>
          <div className="dashLegend">
            <span><i className="lgOk" />Collected</span>
            <span><i className="lgFail" />Failed / Refunded</span>
          </div>
          <div className={"dashChart" + (range === 30 ? " dense" : "")} role="img" aria-label="Merchant collections chart">
            {buckets.map((b, i) => {
              const vOk = valOf(b, "ok"), vFail = valOf(b, "fail"), total = vOk + vFail;
              const show = range === 30 ? (i % 5 === 0 || i === buckets.length - 1) : true;
              return (
                <div key={i} className={"dashCol" + (i === buckets.length - 1 ? " last" : "")}
                  title={`${b.full}: ${b.okCount} paid (${usd(b.okVol)})${b.failCount ? `, ${b.failCount} failed/refunded` : ""}`}>
                  <div className="dashColPlot">
                    {total ? (
                      <div className="dashStack" style={{height: `${Math.max(100 * total / maxBar, 4)}%`}}>
                        <i className="dashFailSeg" style={{height: `${vFail ? 100 * vFail / total : 0}%`}} />
                        <i className="dashOkSeg" style={{height: `${vOk ? 100 * vOk / total : 0}%`}} />
                      </div>
                    ) : <i className="dashZero" />}
                  </div>
                  <span className="dashColLabel">{show ? b.label : "\u00a0"}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mSideStack">
          <div className="card dashDonutCard">
            <div className="dashHead">
              <div><h3>Payment channels</h3><p className="sub">Successful collections</p></div>
            </div>
            {ok.length ? (
              <>
                <div className="dashDonutWrap">
                  <svg viewBox="0 0 84 84" className="dashDonut" role="img" aria-label="Collections by channel">
                    <circle cx="42" cy="42" r="34" fill="none" stroke="#8882" strokeWidth="12" />
                    {donut.map(s => (
                      <circle key={s.k} cx="42" cy="42" r="34" fill="none" stroke={s.color} strokeWidth="12"
                        strokeDasharray={`${Math.max(0, s.len - 1.5)} ${CIRC - Math.max(0, s.len - 1.5)}`}
                        strokeDashoffset={-s.off} transform="rotate(-90 42 42)" />
                    ))}
                  </svg>
                  <div className="dashDonutCenter"><b>{ok.length}</b><span>paid</span></div>
                </div>
                <ul className="dashKinds">
                  {donut.map(s => (
                    <li key={s.k}>
                      <i style={{background: s.color}} />
                      <span>{s.label}</span>
                      <b>{s.count}</b>
                      <small>{Math.round(100 * s.count / ok.length)}%</small>
                    </li>
                  ))}
                </ul>
              </>
            ) : <p className="sub">No payments collected yet. Share your QR code or create a payment link.</p>}
          </div>

          <div className="card mQuickQrCard">
            <div className="mQuickQrBody">
              <div className="mQuickQrThumb">
                <QrSvg text={`LIPAPAY-MERCHANT:${profile.code}`} label={`Merchant QR ${profile.code}`} />
              </div>
              <div className="mQuickQrInfo">
                <span className="mEyebrow">Checkout till</span>
                <b>{profile.code}</b>
                <p className="sub">Display at counter for instant Scan &amp; Pay.</p>
                <a className="dashMore" href={link("QR codes")}>Open QR poster<ArrowRight size={13} /></a>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mLowerGrid">
        <div className="card dashCard">
          <div className="dashHead">
            <div><h3>Latest payments</h3><p className="sub">Most recent customer collections</p></div>
            <a className="dashMore" href={link("Payments")}>All payments<ArrowRight size={13} /></a>
          </div>
          {txs.length ? (
            <ul className="dashFeed">
              {txs.slice(0, 6).map(t => (
                <li key={t.ref}>
                  <span className="dashAvatar">{initials(t.customer)}</span>
                  <span className="dashFeedText">
                    <b>{t.customer}</b>
                    <span>{CHANNEL_LABEL[t.kind] || words(t.kind)} · {t.ref} · {relTime(t.created)}</span>
                  </span>
                  <span className="dashFeedAmt">
                    <b>{money(t.amount, t.currency)}</b>
                    <State v={t.status} />
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="sub">No payments yet.</p>}
        </div>

        <div className="mSideStack">
          <div className="card">
            <div className="dashHead"><h3>Quick actions</h3></div>
            <div className="mActionGrid">
              {quickActions.map(a => (
                <a key={a.label} href={link(a.page)} className={"mActionTile" + (a.primary ? " primary" : "")}>
                  <span className="mActionIcon"><a.icon size={18} /></span>
                  <span className="mActionText">
                    <b>{a.label}</b>
                    <small>{a.desc}</small>
                  </span>
                  <ChevronRight size={15} className="mActionChev" />
                </a>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="dashHead">
              <div><h3>Open links &amp; invoices</h3><p className="sub">Waiting for customer payment</p></div>
              <a className="dashMore" href={link("Payment links")}>Manage<ArrowRight size={13} /></a>
            </div>
            {openReqs.length ? (
              <ul className="mOpenList">
                {openReqs.slice(0, 4).map(r => (
                  <li key={r.code}>
                    <span className="mOpenType">{r.type === "invoice" ? "INV" : "LNK"}</span>
                    <span className="mOpenText">
                      <b>{money(r.amount, r.currency)}</b>
                      <small>{r.code}{r.note ? ` · ${r.note}` : ""}</small>
                    </span>
                    <CopyPill value={payLink(r.code)} label="Copy" />
                  </li>
                ))}
              </ul>
            ) : <p className="sub">No open payment requests right now.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

function RefundDrawer({tx, done}) {
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await call("portal/do", {action: "refund", ref: tx.ref, pin});
      setOpen(false);
      setPin("");
      done(r.message);
    } catch (err) {
      done(err.message, true);
    }
    setBusy(false);
  };
  return (
    <div className="mDetailBlock">
      <Info rows={[
        ["Reference", tx.ref],
        ["Customer", tx.customer],
        ["Phone", tx.phone],
        ["Channel", CHANNEL_LABEL[tx.kind] || words(tx.kind)],
        ["Code / Party", tx.party],
        ["Provider", words(tx.provider || "lipa")],
        ["Amount", money(tx.amount, tx.currency)],
      ]} />
      {tx.status === "succeeded" && (
        <div className="mRefundBox">
          {!open ? (
            <button type="button" className="mini danger" data-act="refund" onClick={() => setOpen(true)}>
              <RotateCcw size={13} />Refund payment
            </button>
          ) : (
            <form className="mRefundForm" onSubmit={submit}>
              <input name="pin" type="password" inputMode="numeric" maxLength={4} autoFocus
                aria-label="Your 4-digit PIN" placeholder="Enter 4-digit PIN" value={pin} onChange={e => setPin(e.target.value)} />
              <button type="submit" className="mini solid" disabled={busy || pin.length < 4} data-confirm="">
                {busy ? "Refunding…" : "Confirm refund"}
              </button>
              <button type="button" className="mini" onClick={() => { setOpen(false); setPin("") }}>Cancel</button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

function PaymentsPage({data, done}) {
  const txs = data.txs || [];
  const ok = txs.filter(t => t.status === "succeeded");
  const refunded = txs.filter(t => t.status === "refunded");
  const failed = txs.filter(t => t.status === "failed");
  const filters = [
    ["All", () => true],
    ["Succeeded", t => t.status === "succeeded"],
    ["Pending", t => t.status === "pending"],
    ["Refunded", t => t.status === "refunded"],
    ["Failed", t => t.status === "failed"],
  ];
  return (
    <div className="mPage">
      <div className="dashStats">
        <div className="card dashStat"><span className="dashIcon"><Wallet size={18} /></span>
          <span className="dashStatText"><span className="dashLabel">Collected volume</span><b>{ok.length ? sum(ok) : "$0.00"}</b><span className="dashSub">{ok.length} succeeded</span></span></div>
        <div className="card dashStat"><span className="dashIcon"><RotateCcw size={18} /></span>
          <span className="dashStatText"><span className="dashLabel">Refunded</span><b>{refunded.length}</b><span className="dashSub">{refunded.length ? sum(refunded) : "$0.00"} returned</span></span></div>
        <div className="card dashStat"><span className="dashIcon"><Clock size={18} /></span>
          <span className="dashStatText"><span className="dashLabel">Failed</span><b>{failed.length}</b><span className="dashSub">Declined or cancelled</span></span></div>
      </div>
      <Table
        name="merchant-payments"
        columns={["Reference", "Date", "Customer", "Channel", "Amount", "Status"]}
        rows={txs}
        cells={t => [t.ref, when(t.created), t.customer, CHANNEL_LABEL[t.kind] || words(t.kind), money(t.amount, t.currency), t.status]}
        filters={filters}
        detail={t => <RefundDrawer tx={t} done={done} />}
      />
    </div>
  );
}

function QrPage({data}) {
  const p = data.profile || {};
  const qrValue = `LIPAPAY-MERCHANT:${p.code}`;
  const qrCount = (data.txs || []).filter(t => t.status === "succeeded" && t.kind === "qr").length;
  return (
    <div className="mSplitGrid">
      <div className="card mPosterCard">
        <div className="mPosterHead">
          <span className="mPosterBrand">LIPA<b>Pay</b></span>
          <span className="mPosterTag">Merchant Checkout</span>
        </div>
        <h2>{p.name}</h2>
        <div className="mPosterQr">
          <QrSvg text={qrValue} label={`Merchant code ${p.code}`} />
        </div>
        <div className="mPosterCode">
          <span>Merchant code</span>
          <CopyPill value={p.code} label={p.code} mono />
        </div>
        <p className="sub">Customers open <b>Scan &amp; Pay</b> in LIPAPay and point their camera here, or enter <b>{p.code}</b>.</p>
        <div className="acts mPosterActs">
          <button type="button" className="mini solid" onClick={() => window.print()}>
            <Printer size={14} />Print counter poster
          </button>
        </div>
      </div>

      <div className="mSideStack">
        <div className="card">
          <h3>Counter checkout guide</h3>
          <ol className="mStepsList">
            <li><b>Display the QR code</b><span>Print this poster or keep it open on your counter tablet.</span></li>
            <li><b>Customer scans &amp; confirms</b><span>They scan the QR or enter till code <b>{p.code}</b>, type the amount, and enter their PIN.</span></li>
            <li><b>Instant confirmation</b><span>Payments appear immediately in <b>Overview</b> and <b>Payments</b> with zero merchant fee on LIPAPay wallet payments.</span></li>
          </ol>
        </div>
        <div className="card">
          <h3>QR &amp; till activity</h3>
          <Info rows={[
            ["Merchant name", p.name],
            ["Till code", p.code],
            ["Paid via QR / Till", `${qrCount} transaction${qrCount === 1 ? "" : "s"}`],
            ["Settlement currency", "USD & CDF"],
          ]} />
        </div>
      </div>
    </div>
  );
}

function RequestsPage({data, kind, done}) {
  const isInvoice = kind === "invoice";
  const noun = isInvoice ? "invoice" : "payment link";
  const title = isInvoice ? "Invoices" : "Payment links";
  const [createdCode, setCreatedCode] = useState("");
  const [previewCode, setPreviewCode] = useState("");
  const rows = (data.requests || []).filter(r => r.type === kind);
  const filters = [
    ["All", () => true],
    ["Open", r => r.status === "Open"],
    ["Paid", r => r.status === "Paid"],
    ["Cancelled", r => r.status === "Cancelled"],
  ];
  const cancelReq = async code => {
    try {
      const r = await call("portal/do", {action: "cancel_request", code});
      done(r.message);
    } catch (e) {
      done(e.message, true);
    }
  };
  return (
    <div className="mRequestsLayout">
      <div className="mSideStack">
        <div className="card pform">
          <h3>New {noun}</h3>
          <p className="sub">{isInvoice ? "Send a formal payment request with an invoice code." : "Create a shareable checkout link or QR code."}</p>
          <Form label={`Create ${noun}`} onSubmit={async f => {
            const r = await call("request", {type: kind, amount: cents(f.amount), note: f.note});
            setCreatedCode(r.code);
            done(`Created. Code ${r.code}.`);
          }}>
            <Field label="Amount (USD)" name="amount" placeholder="25.00" />
            <Field label="Note" name="note" maxLength={80} placeholder={isInvoice ? "Order #1042" : "Coffee & pastry"} />
          </Form>
          {createdCode && <PayCodeCard code={createdCode} onClose={() => setCreatedCode("")} />}
        </div>
      </div>

      <div className="mMainCol">
        <Table
          name={`merchant-${kind}s`}
          id={r => r.code}
          columns={["Code", "Created", "Amount", "Note", "Status", "Actions"]}
          rows={rows}
          filters={filters}
          cells={r => [
            <b key="c">{r.code}</b>,
            when(r.created),
            money(r.amount, r.currency),
            r.note || "—",
            r.status,
            r.status === "Open" ? (
              <div className="acts mRowActs" key="a" onClick={e => e.stopPropagation()}>
                <button type="button" className="mini" data-act="qr" onClick={() => setPreviewCode(previewCode === r.code ? "" : r.code)}>
                  <QrCode size={13} />QR
                </button>
                <CopyPill value={payLink(r.code)} label="Copy link" />
                <Act data-act="cancel_request" danger run={() => cancelReq(r.code)}>Cancel</Act>
              </div>
            ) : "—",
          ]}
        />
        {previewCode && (
          <div className="card">
            <div className="dashHead"><h3>QR &amp; link for {previewCode}</h3></div>
            <PayCodeCard code={previewCode} onClose={() => setPreviewCode("")} />
          </div>
        )}
      </div>
    </div>
  );
}

function CustomersPage({data}) {
  const ok = (data.txs || []).filter(t => t.status === "succeeded");
  const map = new Map();
  ok.forEach(t => {
    const key = `${t.customer}|${t.phone}`;
    if (!map.has(key)) map.set(key, {id: key, name: t.customer, phone: t.phone, txs: [], usd: 0, cdf: 0, last: t.created});
    const c = map.get(key);
    c.txs.push(t);
    if (t.currency === "CDF") c.cdf += t.amount;
    else c.usd += t.amount;
    if (t.created > c.last) c.last = t.created;
  });
  const customers = [...map.values()].sort((a, b) => b.usd - a.usd || b.txs.length - a.txs.length);
  const repeat = customers.filter(c => c.txs.length > 1).length;
  return (
    <div className="mPage">
      <div className="dashStats">
        <div className="card dashStat"><span className="dashIcon"><Users size={18} /></span>
          <span className="dashStatText"><span className="dashLabel">Unique customers</span><b>{customers.length}</b><span className="dashSub">Paid at least once</span></span></div>
        <div className="card dashStat"><span className="dashIcon"><RefreshCw size={18} /></span>
          <span className="dashStatText"><span className="dashLabel">Repeat buyers</span><b>{repeat}</b><span className="dashSub">{customers.length ? Math.round(100 * repeat / customers.length) : 0}% return rate</span></span></div>
        <div className="card dashStat"><span className="dashIcon"><Banknote size={18} /></span>
          <span className="dashStatText"><span className="dashLabel">Total customer spend</span><b>{ok.length ? sum(ok) : "$0.00"}</b><span className="dashSub">{ok.length} paid transactions</span></span></div>
      </div>
      <Table
        name="merchant-customers"
        columns={["Customer", "Phone", "Payments", "Total spent", "Last payment"]}
        rows={customers}
        cells={c => [
          <span className="mCustCell" key="n"><span className="dashAvatar sm">{initials(c.name)}</span><b>{c.name}</b></span>,
          c.phone,
          c.txs.length,
          both(c.usd, c.cdf),
          when(c.last),
        ]}
        detail={c => (
          <div className="mDetailBlock">
            <p className="sub">Recent payments from {c.name}</p>
            <ul className="dashFeed">
              {c.txs.slice(0, 5).map(t => (
                <li key={t.ref}>
                  <span className="dashFeedText"><b>{t.ref}</b><span>{CHANNEL_LABEL[t.kind] || words(t.kind)} · {when(t.created)}</span></span>
                  <span className="dashFeedAmt"><b>{money(t.amount, t.currency)}</b></span>
                </li>
              ))}
            </ul>
          </div>
        )}
      />
    </div>
  );
}

function SettlementsPage({data, done}) {
  const [round, setRound] = useState(0);
  const unsettled = data.unsettled || {usd: 0, cdf: 0};
  const hasMoney = unsettled.usd > 0 || unsettled.cdf > 0;
  const waiting = Boolean(data.waiting_settle);
  const asks = data.asks || [];
  return (
    <div className="mSplitGrid">
      <div className="mSideStack">
        <div className="card mHeroBalance">
          <span className="mEyebrow">Awaiting settlement</span>
          <div className="mHeroAmt">{both(unsettled.usd, unsettled.cdf)}</div>
          <p className="sub">Funds collected from customers and held for bank payout to your business account.</p>
          <div className="mHeroStatus">
            <State v={waiting ? "pending" : hasMoney ? "active" : "closed"} />
            <span>{waiting ? "Payout request pending review" : hasMoney ? "Available to request" : "No unsettled balance"}</span>
          </div>
        </div>

        <div className="card pform">
          <h3>Request bank payout</h3>
          <p className="sub">The administrator sends the money to your bank and records the transfer reference.</p>
          {waiting ? (
            <p className="note" role="status">Your payout request is waiting for the administrator.</p>
          ) : !hasMoney ? (
            <p className="note" role="status">Nothing to settle yet.</p>
          ) : (
            <Form key={round} label="Request settlement" onSubmit={async f => {
              const r = await call("portal/do", {action: "settle_request", note: f.note});
              setRound(n => n + 1);
              done(r.message);
            }}>
              <Field label="Note (optional)" name="note" maxLength={80} required={false} placeholder="Bank account or payout note" />
            </Form>
          )}
        </div>
      </div>

      <div className="mMainCol">
        <Table
          name="merchant-settlements"
          columns={["Date", "Note", "Status", "Bank reference / Reply"]}
          rows={asks}
          cells={a => [when(a.created), a.note || "—", a.status, a.reply || "—"]}
          filters={[
            ["All", () => true],
            ["Pending", a => a.status === "pending"],
            ["Approved", a => a.status === "approved"],
            ["Rejected", a => a.status === "rejected"],
          ]}
        />
      </div>
    </div>
  );
}

function NotificationsPage({data}) {
  const msgs = data.messages || [];
  return (
    <Table
      name="merchant-notifications"
      columns={["Date", "Title", "Message"]}
      rows={msgs}
      cells={m => [when(m.created), <b key="t">{m.title}</b>, m.body]}
    />
  );
}

function SupportPage({data, done}) {
  const [round, setRound] = useState(0);
  const rows = data.support || [];
  return (
    <div className="mSplitGrid">
      <div className="card pform">
        <h3>Write to support</h3>
        <p className="sub">Need help with a settlement, refund, or terminal? Message the LIPAPay operations team.</p>
        <Form key={round} label="Send message" onSubmit={async f => {
          const r = await call("portal/do", {action: "support", message: f.message});
          setRound(n => n + 1);
          done(r.message);
        }}>
          <Field label="How can we help?" name="message" maxLength={500} placeholder="Describe your question or transaction reference…" />
        </Form>
      </div>

      <div className="mMainCol">
        <Table
          name="merchant-support"
          columns={["Date", "Message", "Status", "Reply"]}
          rows={rows}
          cells={r => [when(r.created), r.message, r.status, r.reply || "—"]}
          filters={[
            ["All", () => true],
            ["Open", r => r.status === "open"],
            ["Answered", r => r.status === "answered"],
          ]}
        />
      </div>
    </div>
  );
}

function SettingsPage({data}) {
  const p = data.profile || {};
  const [mode, setMode] = useState(themeMode());
  const pickTheme = m => { setTheme(m); setMode(m); };
  return (
    <div className="mSplitGrid">
      <div className="card">
        <div className="dashHead">
          <div><h3>Business profile</h3><p className="sub">Registered merchant details</p></div>
          <span className="mVerifiedBadge"><ShieldCheck size={14} />{p.suspended ? "Suspended" : "Verified merchant"}</span>
        </div>
        <Info rows={[
          ["Business name", p.name],
          ["Merchant code", p.code],
          ["Sign-in phone", p.phone],
          ["Account status", words(p.status || "active")],
        ]} />
      </div>

      <div className="card">
        <div className="dashHead"><div><h3>Appearance</h3><p className="sub">Choose how the merchant desk looks on this device</p></div></div>
        <div className="mThemePicker" role="group" aria-label="Theme">
          {[["light", "Light", Sun], ["dark", "Dark", Moon], ["system", "System", Monitor]].map(([id, label, Icon]) => (
            <button key={id} type="button" aria-pressed={mode === id} onClick={() => pickTheme(id)}>
              <Icon size={16} /><span>{label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function MerchantPage({page, data, done}) {
  if (!data) return null;
  switch (page) {
    case "Overview": return <Overview data={data} done={done} />;
    case "Payments": return <PaymentsPage data={data} done={done} />;
    case "QR codes": return <QrPage data={data} />;
    case "Payment links": return <RequestsPage data={data} kind="link" done={done} />;
    case "Invoices": return <RequestsPage data={data} kind="invoice" done={done} />;
    case "Customers": return <CustomersPage data={data} />;
    case "Settlements": return <SettlementsPage data={data} done={done} />;
    case "Notifications": return <NotificationsPage data={data} />;
    case "Support": return <SupportPage data={data} done={done} />;
    case "Settings": return <SettingsPage data={data} />;
    default: return <Overview data={data} done={done} />;
  }
}
