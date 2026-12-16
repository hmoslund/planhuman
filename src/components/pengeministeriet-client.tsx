"use client";

import { HomeClient } from "./home-client";

const pengeministerietBranding = {
  logoSrc: "/PM.jpg",
  brandName: "PENGEMINISTERIET",
  tagline: "Privat økonomisk rådgivning",
  heroTitle: "Personlig formueplanlægning og overblik.",
  heroDescription:
    "Følg dine aktiver, gæld, indkomst, mål og pensioner på ét roligt overblik bygget til almindelige mennesker.",
  featureCard1Title: "Én side",
  featureCard1Desc: "Et enkelt dashboard med dine vigtigste formuetal ved hånden.",
  featureCard2Title: "Sikker",
  featureCard2Desc: "Hver bruger har sin egen private formuepost — ingen andre kan se den.",
  featureCard3Title: "Gratis at bruge",
  featureCard3Desc:
    "men bliv premium-bruger, eller donér for at støtte dette projekt og føl dig godt tilpas med det.",
  accessLabel: "Adgang",
  signIn: "Log ind",
  createAccount: "Opret konto",
  loginBtn: "Log ind",
  registerBtn: "Opret konto",
  aliasLabel: "Alias",
  aliasPlaceholder: "dit-alias",
  aliasHint: "Kun små bogstaver, tal, - eller _ — ikke en e-mailadresse, så ingen @ eller prikker.",
  passwordLabel: "Adgangskode",
  passwordPlaceholder: "Din adgangskode",
  countryLabel: "Land",
  countryDK: "Danmark",
  countrySE: "Sverige",
  countryNO: "Norge",
  countryFI: "Finland",
  countryUK: "Storbritannien",
  loginAliasPlaceholder: "dit-alias",
  loginPasswordPlaceholder: "Din adgangskode",
  demoText: "Vil du prøve? Log ind med brugernavn",
  demoAlias: '"demo"',
  demoPassword: 'og adgangskode "demodemo".',
  deleteNotice:
    "Af sikkerhedshensyn slettes brugere uden data efter 2 måneder. Brugere, der ikke har været aktive i 12 måneder, slettes.",
  anonymousText:
    "Denne konto er anonym i sin design — vælg et alias og en adgangskode. Ingen e-mail krævet.",
  requestFailed: "Anmodningen kunne ikke gennemføres.",
  working: "Arbejder...",
  signInBtn: "Log ind",
  createAccountBtn: "Opret konto",
  signedUpWithAlias: "Opret med et alias?",
  recoveryResetDescription:
    "Nulstil din adgangskode med alias og genoprettelseskode fra oprettelsen. Dette udsteder en ny genoprettelseskode — gem den, den erstatter den gamle.",
  resetPasswordBtn: "Nulstil adgangskode",
  recoverySaved: "Jeg har gemt denne genoprettelseskode et sikkert sted.",
  recoveryCodeLabel: "Gem denne nu",
  copyBtn: "Kopier",
  dataHandlingTitle: "Hvordan dine data håndteres",
  dataHandlingP1:
    "Dine data er sikkert hostet og tilhører udelukkende dig. Vi sælger, udlejer eller deler ikke dine personlige eller økonomiske oplysninger.",
  dataHandlingP2:
    "Nye konti er anonyme i deres design — vi beder ikke om dit navn eller din e-mail, kun et alias og en adgangskode. Da der ikke er nogen e-mail på fil, er en engangs genoprettelseskode vist umiddelbart efter oprettelse den eneste vej tilbage til din konto, hvis du glemmer din adgangskode, så gem den et sikkert sted.",
  dataHandlingP3:
    "Hvis du nogensinde beslutter at forlade os, fjerner klik på 'Slet' permanent alle dine data øjeblikkeligt. Vi forbeholder os også ret til at slette dine data for at beskytte dine og andre brugeres data.",
  peopleTitle: "Folkene bag projektet",
  peopleP1:
    "Mange finansielle rådgivere skubber dig mod dyre platforme, og lignende værktøjer driver ofte med fortjeneste eller monetiserer dine private oplysninger.",
  peopleP2:
    "Vi gør tingene anderledes. Vi blev trætte af regneark og bankernes tåbelige systemer — så vi byggede dette som et sikkert, anonymt, non-profit, hobbybaseret projekt — og vi vil ikke have dit navn, kontaktoplysninger osv. Det er dine følsomme data. Hvis du er i stand til at støtte med en kop kaffe — fantastisk. Alle donationer vil blive brugt til at gøre dette bedre for dig.",
  missionTitle: "Vores mission er enkel",
  missionP1:
    "Vi vil give alle adgang til gratis, ligetil værktøjer til at skabe en formueplan og tage kontrol over din økonomiske fremtid.",
  missionP2:
    "For at holde denne tjeneste gratis, samtidig med at vi beskytter dit privatliv, tilbyder vi to enkle muligheder:",
  missionFree: "Gratis plan: Støttet af diskrete annoncer.",
  missionPremium: "Premium-plan: 10 USD i din lokale valuta for at låse op for yderligere funktioner og slå annoncer fra.",
  missionP4: "Hver donation går direkte til hosting, sikkerhed og udvikling af nye fede funktioner.",
  ideaTitle: "Har du en god idé til appen?",
  ideaP1:
    "Hvis du har støttet os med en kop kaffe, vil vi gerne høre dine tanker! Send os en e-mail når som helst på",
  ideaEmail: "people@planhumans.com",
  premiumNote:
    "Nogle funktioner (tilføjelse af mål, ubegrænsede AI-forslag) er kun for premium-brugere. Donér 10 USD for at låse op for premium i 1 år. Løsningen er non--profit. Har du brug for egentlig rådgivning, så kig ind på Pengeministeriets hjemmeside.",
  buymeacoffeeUrl: "https://buymeacoffee.com/planhumans",
  supportTitle: "Støt projektet",
  supportDescription:
    "PENGEMINISTERIET er gratis at bruge. Hvis du finder det nyttigt, overvej at købe os en kop kaffe for at støtte udviklingen.",
  supportLinkText: "buymeacoffee.com/planhumans",
};

export function PengeministerietClient({ formToken, turnstileSiteKey }: { formToken: string; turnstileSiteKey: string | null }) {
  return <HomeClient formToken={formToken} turnstileSiteKey={turnstileSiteKey} branding={pengeministerietBranding} />;
}