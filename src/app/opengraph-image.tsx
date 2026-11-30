import { ImageResponse } from 'next/og';
import { coworkingsData } from '@/lib/data/coworkings';

// Náhled pro sdílení (og:image) celého webu. Dřív tu byla stock fotka
// z Unsplashe, tedy cizí obrázek na cizí doméně, který s katalogem nesouvisel.
// Tohle je vlastní karta v barvách Paper Diary, vykreslená při buildu.
// Počty jsou ze statických dat katalogu.

export const alt = 'COWORKINGS.cz - katalog coworkingů v České republice';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpengraphImage() {
  const active = coworkingsData.filter((cw) => cw.isActive !== false);
  const cities = new Set(active.map((cw) => cw.city)).size;
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%', height: '100%', display: 'flex', flexDirection: 'column',
          justifyContent: 'space-between', background: '#efe9dc', color: '#1a1a1a',
          padding: '70px 80px', borderLeft: '18px solid #c76a54',
        }}
      >
        <div style={{ display: 'flex', fontSize: 34, letterSpacing: 4, color: '#2e5fa1' }}>COWORKINGS.cz</div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 92, lineHeight: 1.02, letterSpacing: -3 }}>
            Coworkingy v Česku
          </div>
          <div style={{ display: 'flex', fontSize: 40, marginTop: 22, color: '#4a4a4a' }}>
            {`${active.length} prostorů ve ${cities} městech. Adresy, vybavení, ceníky.`}
          </div>
        </div>
        <div style={{ display: 'flex', fontSize: 28, color: '#c76a54' }}>www.coworkings.cz</div>
      </div>
    ),
    size
  );
}
