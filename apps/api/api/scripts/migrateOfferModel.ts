import { loadSecrets } from '../config/secrets';
import mongoDBConnection from '../config/mongodb.config';
import { DEFAULT_PRODUCTS } from '../models/billing.model';
import { LEGACY_CREDIT_XAF } from '../models/offer.model';
import { BillingProduct, BillingSubscription } from '../schemas/billing.schema';
import { CreditBalance } from '../schemas/payment.schema';

const APPLY = process.argv.includes('--apply');
const KEEP_ON_SALE = new Set(['wallet-topup']);

async function main(): Promise<void> {
  await loadSecrets();
  await mongoDBConnection.connect();

  const topup = DEFAULT_PRODUCTS.find((product) => product.code === 'wallet-topup')!;
  const hasTopup = await BillingProduct.exists({ code: 'wallet-topup' });
  const onSale = await BillingProduct.find({ isActive: true, code: { $nin: [...KEEP_ON_SALE] } }).select('code name').lean();
  const renewing = await BillingSubscription.countDocuments({ status: { $in: ['active', 'past_due'] }, provider: { $ne: 'beta' }, priceXaf: { $gt: 0 }, cancelAtPeriodEnd: { $ne: true } });
  const legacy = await CreditBalance.aggregate([{ $match: { engine: 'business', balance: { $gt: 0 } } }, { $group: { _id: null, accounts: { $sum: 1 }, credits: { $sum: '$balance' } } }]);
  const legacyAccounts = legacy[0]?.accounts ?? 0;
  const legacyCredits = legacy[0]?.credits ?? 0;

  console.log(`wallet-topup        : ${hasTopup ? 'présent' : 'à créer'}`);
  console.log(`produits à retirer  : ${onSale.length}`);
  for (const product of onSale) console.log(`  · ${product.code} — ${product.name}`);
  console.log(`abonnements payants : ${renewing} se renouvellent encore → fin à l'échéance`);
  console.log(`crédits business    : ${legacyCredits} sur ${legacyAccounts} compte(s) → ${legacyCredits * LEGACY_CREDIT_XAF} F au portefeuille (conversion à la première lecture)`);

  if (!APPLY) {
    console.log('\nRien n’a été modifié. Relancer avec --apply pour appliquer.');
  } else {
    if (!hasTopup) await BillingProduct.create(topup);
    const retired = await BillingProduct.updateMany({ isActive: true, code: { $nin: [...KEEP_ON_SALE] } }, { $set: { isActive: false } });
    const ended = await BillingSubscription.updateMany(
      { status: { $in: ['active', 'past_due'] }, provider: { $ne: 'beta' }, priceXaf: { $gt: 0 }, cancelAtPeriodEnd: { $ne: true } },
      { $set: { cancelAtPeriodEnd: true } }
    );
    console.log(`\n✓ ${retired.modifiedCount} produit(s) retiré(s) de la vente, ${ended.modifiedCount} abonnement(s) arrêté(s) à l'échéance.`);
  }

  await mongoDBConnection.disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await mongoDBConnection.disconnect().catch(() => undefined);
  process.exit(1);
});
