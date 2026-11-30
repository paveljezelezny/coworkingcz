import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

/**
 * Aktivace 30denního zkušebního členství.
 *
 * Placené členství i trial jsou zatím odložené (Stripe čeká na spuštění webu),
 * takže endpoint je zavřený za ENABLE_TRIAL. Bez toho flagu si jakýkoli přihlášený
 * uživatel jedním POSTem sám udělí placený tier (trial_* je v PAID_TIERS).
 * Kód zůstává, po rozhodnutí vlastníka se jen nastaví ENABLE_TRIAL=true.
 */
export async function POST(req: NextRequest) {
  if (process.env.ENABLE_TRIAL !== 'true') {
    return NextResponse.json({ error: 'Nedostupné' }, { status: 404 });
  }

  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Nepřihlášen' }, { status: 401 });
  }

  const userId = session.user.id;
  const body = await req.json().catch(() => ({}));
  const plan: 'monthly' | 'yearly' = body.plan === 'yearly' ? 'yearly' : 'monthly';

  // Trial jen jednou a jen bez existujícího členství - jakýkoli tier
  // (placený, free i propadlý trial_*) aktivaci blokuje, jinak by šel
  // trial obnovovat donekonečna a přepsal by i placené členství.
  const existingProfile = await prisma.coworkerProfile.findUnique({
    where: { userId },
    select: { membershipTier: true },
  });
  if (existingProfile?.membershipTier) {
    return NextResponse.json(
      { error: 'Zkušební období už nejde aktivovat - na účtu už je (nebo bylo) členství.' },
      { status: 409 }
    );
  }

  // 30-day trial end
  const trialEnd = new Date();
  trialEnd.setDate(trialEnd.getDate() + 30);

  // Upsert CoworkerProfile with trial membership
  await prisma.coworkerProfile.upsert({
    where: { userId },
    update: {
      membershipTier: `trial_${plan}`,
      membershipStart: new Date(),
      membershipEnd: trialEnd,
    },
    create: {
      userId,
      membershipTier: `trial_${plan}`,
      membershipStart: new Date(),
      membershipEnd: trialEnd,
      isPublic: true,
    },
  });

  return NextResponse.json({ success: true, trialEnd: trialEnd.toISOString(), plan });
}
