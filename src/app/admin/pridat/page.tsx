'use client';

import { ArrowLeft, Info, Mail } from 'lucide-react';
import Link from 'next/link';

// Přidávání coworkingů přes formulář nebylo nikdy dodělané. Endpoint pro
// vytvoření nového záznamu neexistuje: /api/admin/coworkings umí jen GET a PUT
// na /api/admin/coworkings/[slug] vrací 404, když slug není ve statických
// datech. Veřejný katalog se navíc skládá ze src/lib/data/coworkings.ts plus
// overridů v CoworkingEdit, takže záznam žijící jen v DB by se na webu
// neobjevil. Formulář tady proto nesvítí - sbíral by data, která se zahodí
// (dřív skončil jen alertem). Nové coworkingy se zakládají ručně v datovém
// souboru a nasazují deployem.
//
// Na tuhle stránku už odnikud nevede odkaz: položku v admin navigaci
// (src/app/admin/layout.tsx) ani tlačítko „+ Přidat" na dashboardu
// (src/app/admin/page.tsx) nemá smysl nabízet, dokud funkce není hotová.
// Stránka zůstává jako vysvětlení pro toho, kdo si adresu uložil do záložek.
// Až zakládání dodělá, vrátí se i oba odkazy.
export default function AddCoworkingPage() {
  return (
    <div>
      {/* Top bar - záměrně bez sticky: globální PDNav drží top:0 (z-50),
          takže druhá sticky lišta nahoře by se pod ní schovala. */}
      <div className="bg-white border-b border-gray-200">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between">
          <Link
            href="/admin"
            className="inline-flex items-center gap-2 text-blue-600 hover:text-blue-700 font-medium"
          >
            <ArrowLeft className="w-5 h-5" />
            Zpět
          </Link>
          <h1 className="text-2xl font-bold text-gray-900">Přidat coworking</h1>
          <div className="w-24" />
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white rounded-lg border border-gray-200 p-6 sm:p-8">
          <div className="flex items-start gap-3 mb-6">
            <div className="w-10 h-10 rounded-lg bg-amber-50 flex items-center justify-center flex-shrink-0">
              <Info className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900">
                Zakládání nových coworkingů ještě není hotové
              </h2>
              <p className="text-sm text-gray-600 mt-1">
                Formulář jsme odsud schválně odstranili. Neukládal nic - data se po odeslání zahodila.
              </p>
            </div>
          </div>

          <div className="bg-gray-50 border border-gray-200 rounded-lg p-5 text-sm text-gray-700 space-y-3">
            <p>
              Katalog se zatím skládá ze statického datového souboru a úprav z databáze. Nový
              coworking proto musí nejdřív vzniknout v datech a nasadit se deployem, jinak by se
              na webu neobjevil.
            </p>
            <p>
              <strong>Co s tím zatím:</strong> pošli podklady (název, adresa, město, web, kontakt,
              ceny, fotky) na{' '}
              <a href="mailto:info@coworkings.cz" className="text-blue-600 hover:text-blue-700 font-medium">
                info@coworkings.cz
              </a>{' '}
              a coworking doplníme ručně. Hotový záznam se pak dá upravovat jako každý jiný
              v seznamu na dashboardu.
            </p>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/admin"
              className="px-5 py-2 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 transition-colors"
            >
              Zpět na dashboard
            </Link>
            <a
              href="mailto:info@coworkings.cz?subject=Nov%C3%BD%20coworking%20do%20katalogu"
              className="px-5 py-2 border border-gray-300 text-gray-700 font-medium rounded-lg hover:bg-gray-50 transition-colors inline-flex items-center gap-2"
            >
              <Mail className="w-4 h-4" />
              Poslat podklady
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
