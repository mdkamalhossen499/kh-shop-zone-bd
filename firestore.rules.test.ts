/**
 * Phase 0 TDD Security Rules Test Suite for KH Shop Zone
 * Run against Firebase Emulator with @firebase/rules-unit-testing
 */
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, serverTimestamp } from 'firebase/firestore';
import fs from 'fs';

const PROJECT_ID = 'kh-shop-zone-test';
const VALID_HASH = 'a'.repeat(64);

async function runTests() {
  const testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') },
  });

  const anonDb = testEnv.unauthenticatedContext().firestore();
  const attackerDb = testEnv.authenticatedContext('attacker', { email: 'attacker@gmail.com', email_verified: true }).firestore();
  const spoofAdminDb = testEnv.authenticatedContext('spoof', { email: 'khshopzone@gmail.com', email_verified: false }).firestore();
  const adminDb = testEnv.authenticatedContext('admin1', { email: 'khshopzone@gmail.com', email_verified: true }).firestore();

  // 1. Unauthenticated read on orders (PII protection)
  await assertFails(getDocs(collection(anonDb, 'orders')));
  await assertFails(getDoc(doc(anonDb, 'orders', 'KH-1001')));

  // 2. Non-admin Gmail write on storeConfig
  await assertFails(setDoc(doc(attackerDb, 'storeConfig', 'main'), { categories: ['Hack'] }));

  // 3. Unverified email spoofing admin Gmail
  await assertFails(setDoc(doc(spoofAdminDb, 'products', 'p1'), { id: 'p1', name: 'Spoof' }));

  // 4. Unauthenticated product delete
  await assertFails(deleteDoc(doc(anonDb, 'products', 'prod-watch-01')));

  // 5-9. Dirty checkout order payloads
  await assertFails(setDoc(doc(anonDb, 'orders', 'KH-FAKE1'), { id: 'KH-FAKE1', status: 'Delivered', serverCreatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(anonDb, 'orders', 'KH-FAKE2'), { id: 'KH-FAKE2', status: 'Pending', serverCreatedAt: new Date(2020, 1, 1) }));
  await assertFails(setDoc(doc(anonDb, 'orders', 'KH-FAKE3'), { id: 'KH-FAKE3', status: 'Pending', isVerified: true, serverCreatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(anonDb, 'orders', 'KH-FAKE4'), { id: 'KH-FAKE4', status: 'Pending', serverCreatedAt: serverTimestamp(), phoneHash: VALID_HASH }));

  // 10. ParcelStats inflation attempt
  await assertFails(updateDoc(doc(anonDb, 'parcelStats', VALID_HASH), { deliveredCount: 99 }));

  // 11. TrxID overwrite attempt
  await assertFails(updateDoc(doc(anonDb, 'usedTrxIds', '9A7B2K1L4P'), { trxId: '9A7B2K1L4P' }));

  // 12. Blanket list on orderSummaries or parcelStats
  await assertFails(getDocs(collection(anonDb, 'orderSummaries')));
  await assertFails(getDocs(collection(anonDb, 'parcelStats')));

  // Positive control: Verified admin can list orders
  await assertSucceeds(getDocs(collection(adminDb, 'orders')));

  await testEnv.cleanup();
}

runTests();
