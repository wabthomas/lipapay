import {useState} from "react";
import {ChevronDown, Send} from "lucide-react";
import {api} from "./lib.js";
import {HelpArt, TermsArt} from "./LegalArt.jsx";
import {lang, t} from "./i18n.js";
import {Field, Form, Title} from "./ui.jsx";

// Written for LIPAPay, following the usual structure of mobile money terms (PIN, fees, wrong transfers, complaints).
// A DRAFT: a lawyer must check it against Central Bank of Congo rules before real customers accept it.
const TERMS = {
  en: [
    ["1. About these terms", ["These terms apply when you open or use a LIPAPay account. By creating an account you accept them. If you do not agree, do not use the service."]],
    ["2. Your account", ["You must give your real name and a mobile number that belongs to you. We may ask for an identity document.", "One account is for one person. You have separate US dollar (USD) and Congolese franc (CDF) accounts. LIPAPay is not a bank loan or savings product and pays no interest."]],
    ["3. Your PIN and security", ["Your 4-digit PIN approves your payments. Never share it, not even with an agent or someone who says they work for LIPAPay.", "After 3 wrong PIN attempts your account is locked for 5 minutes. You are signed out after 15 minutes without activity.", "Tell us immediately if your phone or SIM is lost or stolen, or if someone may know your PIN. You are responsible for payments approved with your PIN before you tell us, unless the law says otherwise."]],
    ["4. Payments and limits", ["Check the name, number, amount and fee before you confirm. A transfer to a LIPA wallet goes straight to the recipient. A payment that has succeeded cannot be cancelled by you.", "Until your identity is verified you can pay at most $100 a day. Each payment or deposit is from $1 to $1,000, or the same value in francs. A payment is refused if your balance does not cover the amount and the fee.", "A pending payment is waiting for the provider. Do not send it again until it succeeds or fails."]],
    ["5. Fees and exchange rate", ["The fee is shown before you confirm. LIPA wallet transfers and merchant payments are free. Transfers to mobile money cost 1.5% (at least $0.50), bills $0.25 and airtime 1%. LIPAPay charges no fee for deposits; your mobile money operator may.", "Limits and fixed fees in francs follow the exchange rate shown in the app."]],
    ["6. Wrong transfers and reversals", ["A LIPA wallet transfer can be blocked from its receipt only within 30 minutes of the recipient receiving the money. After 30 minutes the transfer is considered correct and cannot be blocked.", "Only an administrator can refund. An administrator consults both of you before refunding or releasing it. A mobile money transfer can also be blocked within 30 minutes: an administrator then asks the operator to return the money, which cannot be guaranteed. You can also report a problem from Help and support to request an administrator’s help. A reversal is normally completed within 5 working days and at most 15 once confirmed.", "We cannot promise to recover money that has already been spent or withdrawn, or settle a dispute between you and the person you paid."]],
    ["7. Fraud and forbidden use", ["Do not use LIPAPay for fraud, money laundering, financing crime or with someone else's identity. We may delay, block or report suspicious payments and suspend accounts as the law requires."]],
    ["8. Complaints", ["Send complaints from Help and support within 30 days of noticing the problem. If you are not satisfied with our answer, you may take it to the Central Bank of Congo or the courts."]],
    ["9. Your information", ["We keep your name, number, email, photo and transaction history to run your account, prevent fraud and meet legal duties.", "If you verify your identity, we keep your ID photo and selfies, with your consent, and our staff compare them.", "Other LIPAPay customers who type your number can see your name, so they can check they are paying the right person.", "We do not sell your information. We share it only with payment providers needed for your transaction, and with authorities when the law requires."]],
    ["10. Availability, changes and closing", ["The service may be interrupted for maintenance or by network or provider faults. We will tell you in advance about important changes to these terms or fees.", "You may ask to close your account at any time. Your remaining balance is returned after identity checks. These terms are governed by the laws of the Democratic Republic of the Congo."]],
  ],
  fr: [
    ["1. Objet", ["Ces conditions s’appliquent à l’ouverture et à l’utilisation d’un compte LIPAPay. En créant un compte, vous les acceptez. Sinon, n’utilisez pas le service."]],
    ["2. Votre compte", ["Vous devez donner votre vrai nom et un numéro mobile qui vous appartient. Une pièce d’identité peut être demandée.", "Un compte appartient à une seule personne. Vous avez des comptes séparés en dollars (USD) et en francs congolais (CDF). LIPAPay n’est ni un prêt ni une épargne et ne verse pas d’intérêts."]],
    ["3. PIN et sécurité", ["Votre PIN à 4 chiffres autorise vos paiements. Ne le partagez jamais, même avec un agent ou une personne disant travailler pour LIPAPay.", "Après 3 PIN erronés, le compte est bloqué 5 minutes. Vous êtes déconnecté après 15 minutes d’inactivité.", "Prévenez-nous immédiatement en cas de perte ou de vol du téléphone ou de la SIM, ou si quelqu’un connaît votre PIN. Vous êtes responsable des paiements autorisés avec votre PIN avant ce signalement, sauf si la loi en dispose autrement."]],
    ["4. Paiements et limites", ["Vérifiez le nom, le numéro, le montant et les frais avant de confirmer. Un transfert vers un portefeuille LIPA arrive directement chez le destinataire. Vous ne pouvez pas annuler un paiement réussi.", "Tant que votre identité n’est pas vérifiée, vous pouvez payer au plus 100 $ par jour. Chaque paiement ou dépôt va de 1 $ à 1 000 $, ou l’équivalent en francs. Il est refusé si le solde ne couvre pas le montant et les frais.", "Un paiement en attente dépend de l’opérateur. Ne le renvoyez pas avant qu’il réussisse ou échoue."]],
    ["5. Frais et taux de change", ["Les frais s’affichent avant la confirmation. Les transferts LIPA et les paiements marchands sont gratuits. Les transferts vers le mobile money coûtent 1,5 % (au moins 0,50 $), les factures 0,25 $ et le crédit téléphonique 1 %. LIPAPay ne facture pas les dépôts ; votre opérateur peut le faire.", "Les limites et frais fixes en francs suivent le taux affiché dans l’application."]],
    ["6. Erreurs de transfert", ["Un transfert LIPA ne peut être bloqué depuis son reçu que dans les 30 minutes suivant la réception par le destinataire. Passé ce délai, le transfert est considéré comme correct et ne peut plus être bloqué.", "Seul un administrateur peut rembourser. Un administrateur consulte les deux parties avant de rembourser ou débloquer. Un transfert mobile money peut aussi être bloqué dans les 30 minutes : un administrateur demande alors à l’opérateur de rendre l’argent, sans garantie. Vous pouvez aussi signaler un problème depuis Aide et assistance pour demander l’intervention de l’administrateur. Une fois confirmé, le remboursement prend normalement 5 jours ouvrables, 15 au maximum.", "Nous ne pouvons pas garantir la récupération d’un argent déjà dépensé ou retiré, ni trancher un litige entre vous et la personne payée."]],
    ["7. Fraude et usages interdits", ["N’utilisez pas LIPAPay pour la fraude, le blanchiment, le financement d’activités criminelles ou sous une fausse identité. Nous pouvons retarder, bloquer ou signaler un paiement suspect et suspendre un compte comme la loi l’exige."]],
    ["8. Réclamations", ["Envoyez vos réclamations depuis Aide et assistance dans les 30 jours. Si la réponse ne vous satisfait pas, vous pouvez saisir la Banque Centrale du Congo ou les tribunaux."]],
    ["9. Vos données", ["Nous conservons nom, numéro, e-mail, photo et historique pour gérer le compte, prévenir la fraude et respecter la loi.", "Si vous vérifiez votre identité, nous conservons, avec votre accord, la photo de votre pièce et vos selfies, comparés par notre équipe.", "Les clients LIPAPay qui saisissent votre numéro voient votre nom, pour vérifier qu’ils paient la bonne personne.", "Nous ne vendons pas vos données. Elles sont partagées seulement avec les opérateurs nécessaires à la transaction et les autorités quand la loi l’exige."]],
    ["10. Disponibilité, modifications et clôture", ["Le service peut être interrompu pour maintenance ou panne réseau. Les changements importants des conditions ou frais seront annoncés à l’avance.", "Vous pouvez demander la clôture du compte à tout moment. Le solde restant est rendu après vérification d’identité. Le droit de la République démocratique du Congo s’applique."]],
  ],
};

const FAQ = {
  en: [
    ["I sent money to the wrong number", "Open the receipt in History and tap “Block the transaction” within 30 minutes; after that it is considered correct. You can also report it below to request an administrator’s help."],
    ["My payment says pending", "The provider has not answered yet. Wait, and do not send it again. If it stays pending, report it with its reference."],
    ["My deposit did not arrive", "Check that you approved the request on the phone you deposited from. If money left that phone, report it with the reference."],
    ["I forgot my PIN", "On the sign-in screen tap “Forgot PIN?”. We send a code to your number so you can choose a new PIN."],
    ["What are the fees?", "LIPA transfers and merchants are free. Mobile money 1.5% (at least $0.50), bills $0.25, airtime 1%. The fee is always shown before you confirm."],
    ["How do I request money?", "Tap “Request with QR” on Home, enter the amount and share the QR code or payment code."],
    ["I think someone is scamming me", "Do not send money or share your PIN or verification code. LIPAPay staff never ask for them. Report it below."],
  ],
  fr: [
    ["J’ai envoyé de l’argent au mauvais numéro", "Ouvrez le reçu dans l’historique et touchez « Bloquer la transaction » dans les 30 minutes ; ensuite elle est considérée comme correcte. Vous pouvez aussi la signaler ci-dessous pour demander l’intervention de l’administrateur."],
    ["Mon paiement est en attente", "L’opérateur n’a pas encore répondu. Patientez sans le renvoyer. S’il reste en attente, signalez-le avec sa référence."],
    ["Mon dépôt n’est pas arrivé", "Vérifiez que vous avez approuvé la demande sur le téléphone utilisé. Si l’argent a été débité, signalez-le avec la référence."],
    ["J’ai oublié mon PIN", "Sur l’écran de connexion, touchez « PIN oublié ». Nous envoyons un code à votre numéro pour choisir un nouveau PIN."],
    ["Quels sont les frais ?", "Transferts LIPA et marchands gratuits. Mobile money 1,5 % (au moins 0,50 $), factures 0,25 $, crédit 1 %. Les frais s’affichent toujours avant de confirmer."],
    ["Comment demander de l’argent ?", "Touchez « Demander par QR » à l’accueil, saisissez le montant et partagez le code QR ou le code de paiement."],
    ["Je pense être victime d’une arnaque", "N’envoyez rien et ne partagez ni PIN ni code de vérification. LIPAPay ne les demande jamais. Signalez-le ci-dessous."],
  ],
};

export const TOPICS = [["wrong", "Wrong transfer"], ["payment", "Payment or deposit problem"], ["fraud", "Fraud or scam"], ["account", "My account or PIN"], ["other", "Something else"]];

export function TermsText() {
  return (
    <div className="legaltext">
      <p className="hint">{t("Draft · December 2026")}</p>
      {(TERMS[lang()] || TERMS.en).map(([head, lines]) => <section key={head}><h3>{head}</h3>{lines.map(x => <p key={x}>{x}</p>)}</section>)}
    </div>
  );
}

export const Faq = () => <div className="faq">{(FAQ[lang()] || FAQ.en).map(([q, a]) => <details key={q} className="card"><summary>{q}<ChevronDown size={18} /></summary><p>{a}</p></details>)}</div>;

export const TermsPage = () => <><Title>{t("Terms and conditions")}</Title><TermsArt /><TermsText /></>;

export function HelpPage({me}) {
  const [reports, setReports] = useState(me.reports || []), [sent, setSent] = useState(0), [topic, setTopic] = useState("wrong");
  const name = id => t((TOPICS.find(x => x[0] === id) || TOPICS[4])[1]);
  return (
    <>
      <Title>{t("Help and support")}</Title>
      <HelpArt />
      <h3>{t("Common questions")}</h3>
      <Faq />
      <h3>{t("Report a problem")}</h3>
      {sent > 0 && <div className="note" role="status">{t("Your message was received.")}</div>}
      <label htmlFor="topic">{t("Topic")}</label>
      <select id="topic" value={topic} onChange={e => setTopic(e.target.value)}>{TOPICS.map(([id]) => <option key={id} value={id}>{name(id)}</option>)}</select>
      <Form key={sent} label={<><Send size={17} /> {t("Send message")}</>} onSubmit={async f => { setReports((await api("support", {...f, topic})).reports); setSent(n => n + 1) }}>
        <Field label={t("Transaction reference (optional)")} name="ref" maxLength={24} autoComplete="off" />
        <label htmlFor="message">{t("What happened?")}</label>
        <textarea id="message" name="message" rows={4} maxLength={500} />
      </Form>
      <p className="hint">{t("Never write your PIN or verification code.")}</p>
      {reports.length > 0 && <><h3>{t("Your messages")}</h3>{reports.map(r => <div className="card report" key={r.id}><b>{name(r.topic)}</b><small>{new Date(r.created * 1000).toLocaleDateString()}{r.ref ? " · " + r.ref : ""}</small><p>{r.message}</p></div>)}</>}
    </>
  );
}
