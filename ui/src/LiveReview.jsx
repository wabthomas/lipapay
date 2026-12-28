import {useEffect, useRef, useState} from "react";
import {Activity, ChevronDown, ChevronRight, ChevronUp, TrendingUp} from "lucide-react";
import {usd} from "./lib.js";

const money = (v, c) => c === "CDF" ? `${v.toLocaleString("en-US")} CDF` : usd(v);
const both = (d, f) => usd(d) + (f ? ` + ${f.toLocaleString("en-US")} CDF` : "");
const sumBy = (rows, key) => [
  rows.filter(x => x.currency === "USD").reduce((s, x) => s + (x[key] || 0), 0),
  rows.filter(x => x.currency === "CDF").reduce((s, x) => s + (x[key] || 0), 0),
];
const shortTime = ts => new Date(ts * 1000).toLocaleTimeString("en-GB", {hour: "2-digit", minute: "2-digit", second: "2-digit"});
const txShortTime = ts => new Date(ts * 1000).toLocaleTimeString("en-GB", {hour: "2-digit", minute: "2-digit"});
const words = s => String(s || "").replace(/_/g, " ");
const TONE = {succeeded: "ok", pending: "wait", failed: "bad", refunded: "bad", blocked: "bad"};

export default function LiveReview({data, updatedAt, href, profile}) {
  const [open, setOpen] = useState(true);
  const [fresh, setFresh] = useState(() => new Set());
  const seen = useRef(null);

  const txs = data?.txs || [];
  const ok = txs.filter(t => t.status === "succeeded");
  const pending = txs.filter(t => t.status === "pending");
  const todayStart = new Date().setHours(0, 0, 0, 0) / 1000;
  const okToday = ok.filter(t => t.created >= todayStart);

  const [feeUsd, feeCdf] = sumBy(ok, "fee");
  const [todayFeeUsd, todayFeeCdf] = sumBy(okToday, "fee");
  const [volUsd, volCdf] = sumBy(ok, "amount");

  // Highlight newly arrived transactions when the live feed updates
  useEffect(() => {
    const refs = new Set(txs.slice(0, 20).map(t => t.ref));
    if (seen.current === null) {
      seen.current = refs;
      return;
    }
    const added = [...refs].filter(r => !seen.current.has(r));
    seen.current = refs;
    if (added.length) {
      setFresh(new Set(added));
      const timer = setTimeout(() => setFresh(new Set()), 4000);
      return () => clearTimeout(timer);
    }
  }, [txs]);

  // Show upcoming/pending transactions first, then the newest live updates
  const feed = [...pending, ...txs.filter(t => t.status !== "pending")].slice(0, 8);

  return (
    <div className={"livestrip" + (open ? "" : " is-mini")} role="region" aria-label="Live administrative financial review" data-live-panel="">
      <div className="livestripTop">
        <div className="livestripBadge">
          <i className="livedot" />
          <strong>LIVE REVIEW</strong>
          {updatedAt && <span className="livetime">{shortTime(updatedAt)}</span>}
        </div>

        <div className="livestripStats">
          <span className="livestat main">
            <TrendingUp size={12} />
            <small>Benefits</small>
            <b>{both(feeUsd, feeCdf)}</b>
          </span>
          <span className="livestat">
            <small>Today</small>
            <b>{both(todayFeeUsd, todayFeeCdf)}</b>
          </span>
          <span className="livestat">
            <small>Volume</small>
            <b>{both(volUsd, volCdf)}</b>
          </span>
          {pending.length > 0 && <em className="livepend">{pending.length} pending</em>}
        </div>

        <div className="livestripRight">
          <a href={href("Transactions")}>Transactions <ChevronRight size={12} /></a>
          <a href={href("Reports & analytics")}>Benefits <ChevronRight size={12} /></a>
          {profile}
          <button type="button" className="liveclose" onClick={() => setOpen(v => !v)}
            title={open ? "Collapse live feed" : "Expand live feed"}
            aria-label={open ? "Collapse live feed" : "Expand live feed"}>
            {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {open && (
        <div className="livestripFeed">
          <span className="livestripFeedLabel"><Activity size={12} /> Live</span>
          {feed.length ? feed.map(t => (
            <a key={t.ref} href={href("Transactions")}
              className={"livetxChip" + (t.status === "pending" ? " is-pending" : "") + (fresh.has(t.ref) ? " is-fresh" : "")}>
              <b>{t.customer}</b>
              <span className="livetxAmt">{money(t.amount, t.currency)}</span>
              {t.fee > 0 && <em className="livefee">+{money(t.fee, t.currency)}</em>}
              <span className={"state " + (TONE[t.status] || "")}>{words(t.status)}</span>
              <small>{txShortTime(t.created)}</small>
            </a>
          )) : <span className="liveempty">No transactions yet.</span>}
        </div>
      )}
    </div>
  );
}
