import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

/**
 * GET /api/coworking-edits?slug=<slug>
 *
 * Returns:
 *   { exists: boolean, ownedByMe: boolean }
 *
 * Jednoslugová varianta .../coworking-edits/bulk-status. Odpovídá na otázku
 * „má tenhle coworking schváleného správce a jsem to já?". Katalog i /spravce
 * dnes volají jen bulk-status, tenhle endpoint nemá v aplikaci volajícího
 * (komponenta ClaimButton.tsx byla smazána jako mrtvý kód).
 *
 * **Zdroj pravdy pro vlastnictví = `CoworkingClaim` se status='approved'.**
 * `CoworkingEdit` je jen data-override tabulka - řádek tam vznikne i když
 * coworking upraví super_admin, takže by CTA tvrdilo „už má správce" u každého
 * editovaného coworkingu. Stejné pravidlo drží .../coworking-edits/bulk-status.
 *
 * Privacy: returns booleans only, never the owner's identity.
 */
export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get('slug');
  if (!slug) {
    return NextResponse.json({ error: 'Chybí slug' }, { status: 400 });
  }

  try {
    const owner = await prisma.coworkingClaim.findFirst({
      where: { coworkingSlug: slug, status: 'approved' },
      select: { userId: true },
    });
    if (!owner) {
      return NextResponse.json({ exists: false, ownedByMe: false });
    }
    const session = await getServerSession(authOptions);
    const myId = session?.user?.id;
    return NextResponse.json({
      exists: true,
      ownedByMe: !!(myId && owner.userId === myId),
    });
  } catch (err) {
    // Chyba DB nesmí vypadat jako „coworking je volný", proto 503 místo
    // exists: false. Jak se s tím volající vypořádá, je na něm.
    console.error('[coworking-edits] ownership lookup failed:', (err as Error).message);
    return NextResponse.json({ error: 'Nelze ověřit vlastnictví' }, { status: 503 });
  }
}
