import type { Metadata } from 'next';
import { pageMeta } from '@/lib/site';
import { PDLegalPage, PDLegalSection } from '@/components/paper-diary/PDLegalPage';
import { PD } from '@/components/paper-diary/tokens';
import { OPERATOR, OPERATOR_LEGAL, OPERATOR_VAT_NOTE } from '@/lib/operator';

export const metadata: Metadata = pageMeta({
  title: 'Obchodní podmínky',
  description:
    'Všeobecné obchodní podmínky používání platformy COWORKINGS.cz.',
  path: '/podminky',
});

export default function TermsPage() {
  const linkStyle = { color: PD.coral, textDecoration: 'underline' };
  return (
    <PDLegalPage
      title="Obchodní podmínky"
      handSubtitle="↘ jak to funguje formálně"
      effectiveDate="3. listopadu 2026"
    >
      <PDLegalSection heading="1. Úvodní ustanovení">
        <p>
          Tyto obchodní podmínky upravují používání platformy COWORKINGS.cz, která propojuje
          uživatele (coworkery) s provozovateli coworkingových prostor v České republice.
        </p>
        <p style={{ marginTop: 10 }}>
          Platformu provozuje {OPERATOR_LEGAL} (dále jen „provozovatel platformy“).
          Kontaktní e-mail:{' '}
          <a href={`mailto:${OPERATOR.email}`} style={linkStyle}>
            {OPERATOR.email}
          </a>.
        </p>
      </PDLegalSection>

      <PDLegalSection heading="2. Registrace a účet">
        <p>
          Pro využívání některých funkcí je třeba registrace. Uživatel odpovídá za správnost údajů
          a za zabezpečení svých přihlašovacích údajů.
        </p>
      </PDLegalSection>

      <PDLegalSection heading="3. Služby a rezervace">
        <p>
          Platforma zprostředkovává rezervace coworkingových prostor. Smlouva o poskytnutí prostoru
          vzniká mezi uživatelem a konkrétním coworkingem. COWORKINGS.cz vystupuje jako
          zprostředkovatel.
        </p>
      </PDLegalSection>

      <PDLegalSection heading="4. Platební podmínky">
        <p>
          Platby za placené služby platformy zpracovává Stripe. {OPERATOR_VAT_NOTE} Storno podmínky
          se řídí pravidly konkrétního coworkingu.
        </p>
      </PDLegalSection>

      <PDLegalSection heading="5. Trvání předplatného a odstoupení od smlouvy">
        <p>
          Smlouva o používání platformy se uzavírá na dobu neurčitou. Placené členství se sjednává
          na měsíc nebo na rok a automaticky se obnovuje, dokud ho nezrušíte. Zrušit ho můžete
          kdykoli ve svém profilu, zůstává vám do konce zaplaceného období a nevyužitá část se
          nevrací, pokud se nedohodneme jinak.
        </p>
        <p style={{ marginTop: 10 }}>
          Jste-li spotřebitel, máte právo odstoupit od smlouvy uzavřené na dálku do 14 dnů ode dne
          jejího uzavření, a to bez udání důvodu. Stačí nám napsat na{' '}
          <a href={`mailto:${OPERATOR.email}`} style={linkStyle}>
            {OPERATOR.email}
          </a>
          . Pokud jste nás výslovně požádali, abychom službu začali poskytovat už během té lhůty,
          uhradíte poměrnou část ceny za dobu, po kterou jste ji využívali. Zaplacené peníze vám
          vrátíme do 14 dnů od odstoupení, stejnou cestou, jakou jste platili.
        </p>
      </PDLegalSection>

      <PDLegalSection heading="6. Práva a povinnosti">
        <p>
          Uživatel se zavazuje dodržovat pravidla konkrétního coworkingu a obecné zásady slušného
          chování. Provozovatel platformy si vyhrazuje právo pozastavit účet porušující tyto
          podmínky.
        </p>
      </PDLegalSection>

      <PDLegalSection heading="7. Odpovědnost">
        <p>
          COWORKINGS.cz neodpovídá za škody vzniklé při užívání coworkingového prostoru - tuto
          odpovědnost nese provozovatel daného prostoru.
        </p>
      </PDLegalSection>

      <PDLegalSection heading="8. Reklamace a spory">
        <p>
          Reklamace lze zaslat na{' '}
          <a href={`mailto:${OPERATOR.email}`} style={linkStyle}>
            {OPERATOR.email}
          </a>. Reklamace vyřizujeme do 30 dnů.
        </p>
        <p style={{ marginTop: 10 }}>
          Jste-li spotřebitel a s vyřízením nesouhlasíte, můžete se obrátit na Českou obchodní
          inspekci, která je subjektem mimosoudního řešení spotřebitelských sporů: Česká obchodní
          inspekce, Ústřední inspektorát - oddělení ADR, Gorazdova 1969/24, 120 00 Praha 2,{' '}
          <a
            href="https://coi.gov.cz/informace-o-adr/"
            target="_blank"
            rel="noopener noreferrer"
            style={linkStyle}
          >
            coi.gov.cz
          </a>
          . Řízení je pro spotřebitele bezplatné.
        </p>
      </PDLegalSection>

      <PDLegalSection heading="9. Nezávislost katalogu">
        <p>
          Provozovatel platformy je zároveň provozovatelem části inzerovaných prostor, konkrétně
          <strong> Pracovna Vlkova 36</strong> a <strong>Pracovna Zlatnická 12</strong>. Zařazení
          do katalogu ani pořadí ve výpisu tím nejsou ovlivněné a za zápis si od vlastních prostor
          neúčtujeme jiné podmínky než od ostatních. U obou je to uvedené přímo na jejich stránce.
        </p>
      </PDLegalSection>

      <PDLegalSection heading="10. Změny podmínek">
        <p>
          Podmínky můžeme měnit, zejména když se změní služba nebo právní předpisy. Změnu oznámíme
          e-mailem nebo v aplikaci nejméně 30 dní předem. Pokud se změnou nesouhlasíte, můžete do
          dne její účinnosti smlouvu bez sankce vypovědět a nevyužité předplatné vám poměrně
          vrátíme. Pokračováním v užívání po dni účinnosti změnu přijímáte.
        </p>
      </PDLegalSection>

      <PDLegalSection heading="11. Závěrečná ustanovení">
        <p>
          Tyto podmínky se řídí právem České republiky. Tato verze je účinná od data uvedeného
          v záhlaví. Změny se řídí článkem 10.
        </p>
      </PDLegalSection>
    </PDLegalPage>
  );
}
