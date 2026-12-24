import {ArrowRight, Bell, HandCoins, History, PlusCircle, QrCode, ReceiptText, ScanLine, Send, ShieldCheck, Snowflake, UserRound} from "lucide-react";
import {go} from "./lib.js";
import {lang, t} from "./i18n.js";
import {Title} from "./ui.jsx";
import "./guide.css";

// [icon, page to open, [English title, steps...], [French title, steps...]]
const GUIDE = [
  [UserRound, "account", ["Set up your account", "Sign up with your own mobile number and confirm the code.", "Choose a 4-digit PIN and never share it.", "Verify your identity to pay more than $100 a day."],
    ["Créer votre compte", "Inscrivez-vous avec votre numéro et confirmez le code.", "Choisissez un PIN à 4 chiffres et ne le partagez jamais.", "Vérifiez votre identité pour payer plus de 100 $ par jour."]],
  [PlusCircle, "deposit", ["Add money", "Tap the green + on Home.", "Type a mobile money number and an amount.", "Approve the request on that phone."],
    ["Ajouter de l’argent", "Touchez le + vert à l’accueil.", "Saisissez un numéro mobile money et un montant.", "Approuvez la demande sur ce téléphone."]],
  [Send, "send", ["Send money", "Tap Send, then enter the number and amount.", "Check the name and fee, then confirm with your PIN.", "To a LIPA wallet, the money arrives at once."],
    ["Envoyer de l’argent", "Touchez Envoyer, puis saisissez le numéro et le montant.", "Vérifiez le nom et les frais, puis confirmez avec votre PIN.", "Vers un portefeuille LIPA, l’argent arrive immédiatement."]],
  [HandCoins, "home", ["Receive money", "Money sent to you goes straight into your wallet.", "You do not need to do anything.", "Open Notifications or History to see who sent it."],
    ["Recevoir de l’argent", "L’argent qu’on vous envoie arrive directement dans votre portefeuille.", "Vous n’avez rien à faire.", "Ouvrez Notifications ou l’historique pour voir qui l’a envoyé."]],
  [ScanLine, "pay", ["Pay a shop", "Tap Scan and point the camera at the shop’s QR code.", "Or type the merchant code.", "Confirm with your PIN."],
    ["Payer un commerce", "Touchez Scanner et visez le code QR du commerce.", "Ou saisissez le code marchand.", "Confirmez avec votre PIN."]],
  [ReceiptText, "home", ["Bills and airtime", "Choose Pay bills or Airtime on Home.", "Enter the account or mobile number and the amount.", "Keep the receipt."],
    ["Factures et crédit", "Choisissez Payer des factures ou Crédit à l’accueil.", "Saisissez le numéro de compte ou mobile et le montant.", "Gardez le reçu."]],
  [QrCode, "home", ["Ask to be paid", "Tap Request with QR on Home.", "Enter the amount.", "Share the QR code or payment code."],
    ["Demander un paiement", "Touchez Demander par QR à l’accueil.", "Saisissez le montant.", "Partagez le code QR ou le code de paiement."]],
  [History, "history", ["Follow your money", "History lists every payment.", "Tap one to open its receipt.", "The eye on Home shows or hides your balance."],
    ["Suivre votre argent", "L’historique liste chaque paiement.", "Touchez-en un pour ouvrir son reçu.", "L’œil à l’accueil affiche ou masque votre solde."]],
  [Snowflake, "history", ["Wrong number?", "Open the payment and tap Block within 30 minutes. After that it is considered correct.", "An administrator speaks to both people.", "Only an administrator can refund."],
    ["Mauvais numéro ?", "Ouvrez le paiement et touchez Bloquer dans les 30 minutes. Ensuite, il est considéré comme correct.", "Un administrateur parle aux deux personnes.", "Seul un administrateur peut rembourser."]],
  [Bell, "inbox", ["Notifications", "The bell on Home shows new messages.", "Choose sound and vibration in Notification settings."],
    ["Notifications", "La cloche à l’accueil montre les nouveaux messages.", "Choisissez son et vibration dans les réglages."]],
  [ShieldCheck, "help", ["Stay safe", "LIPAPay staff never ask for your PIN or code.", "Do not accept money from strangers who ask you to send it back.", "Report anything strange in Help and support."],
    ["Restez prudent", "LIPAPay ne demande jamais votre PIN ni votre code.", "Méfiez-vous des inconnus qui vous demandent de renvoyer de l’argent.", "Signalez tout problème dans Aide et assistance."]],
];

export default function Guide() {
  return (
    <>
      <Title sub={t("Step by step: tap a topic to read it.")}>{t("How to use LIPAPay")}</Title>
      {GUIDE.map(([Icon, page, en, fr], i) => {
        const [title, ...steps] = lang() === "fr" ? fr : en;
        return (
          <details key={en[0]} className="card guide" style={{"--i": i}} name="guide" open={i === 0 || undefined}>
            <summary><i><Icon size={20} /></i><b>{title}</b></summary>
            <ol>{steps.map((s, n) => <li key={s} style={{"--n": n}}>{s}</li>)}</ol>
            <button type="button" className="link" data-guide={page} onClick={() => go(page)}>{t("Open")} <ArrowRight size={14} /></button>
          </details>
        );
      })}
    </>
  );
}
