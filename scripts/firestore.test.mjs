import {after,before,test} from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {initializeApp,deleteApp} from 'firebase/app';
import {getAuth,connectAuthEmulator,createUserWithEmailAndPassword,signInWithEmailAndPassword,signOut}
  from 'firebase/auth';
import {doc,collection,query,limit,getDoc,getDocs,setDoc,deleteDoc,updateDoc,serverTimestamp,Timestamp,writeBatch,FieldPath,
  getFirestore,connectFirestoreEmulator} from 'firebase/firestore';
import {ids} from '../identity.mjs';
import {initializeApp as initializeAdmin,deleteApp as deleteAdmin} from 'firebase-admin/app';
import {getFirestore as adminFirestore} from 'firebase-admin/firestore';
import {getAuth as adminAuth} from 'firebase-admin/auth';
import {migrate} from './migrate-legacy.mjs';
const projectId='demo-ar-royal';
let env,a,b,outsider,anonymous,admin;
before(async()=>{
  env=await initializeTestEnvironment({projectId,firestore:{rules:fs.readFileSync('firestore.rules','utf8')}});
  admin=initializeAdmin({projectId},'legacy-migration-test');
  a=env.authenticatedContext(ids[0]).firestore();
  b=env.authenticatedContext(ids[1]).firestore();
  outsider=env.authenticatedContext('outsider').firestore();
  anonymous=env.unauthenticatedContext().firestore();
});
after(async()=>{ await env?.cleanup(); if(admin) await deleteAdmin(admin); });
const answer=()=>({answer:'تجربة',question:'ما رأيك؟',updatedAt:serverTimestamp()});
const photo=uid=>({uid,createdAt:serverTimestamp(),date:'2026-12-12',caption:'ذكرى',image:'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ=='});
const chat=uid=>({uid,createdAt:serverTimestamp(),text:'رسالة خاصة',questionId:'',replyTo:''});
test('legacy answers retain their IDs and are hidden until the reader responds',async()=>{
  const own=db=>doc(db,'answers',ids[0],'questions','know-0');
  const other=db=>doc(db,'answers',ids[1],'questions','know-0');
  await env.withSecurityRulesDisabled(async ctx=>setDoc(own(ctx.firestore()),{answer:'إجابة محفوظة',question:'سؤال قديم'}));
  await assertFails(getDoc(own(b)));
  await assertSucceeds(getDoc(own(a)));
  await assertFails(setDoc(own(b),answer()));
  await assertSucceeds(setDoc(other(b),answer()));
  assert.equal((await assertSucceeds(getDoc(own(b)))).data().answer,'إجابة محفوظة');
  await assertSucceeds(getDocs(collection(a,'answers',ids[0],'questions')));
  await assertFails(getDocs(collection(b,'answers',ids[0],'questions')));
  await assertFails(getDoc(own(outsider)));
  await assertFails(deleteDoc(own(a)));
  await assertSucceeds(setDoc(own(a),answer()));
});
test('chat is private, sender-authenticated, append-only, and reactions are isolated',async()=>{
  const ref=db=>doc(db,'royalChat','first');
  await assertFails(setDoc(ref(b),chat(ids[0])));
  await assertSucceeds(setDoc(ref(a),chat(ids[0])));
  await assertSucceeds(getDocs(query(collection(b,'royalChat'),limit(30))));
  await assertFails(getDoc(ref(anonymous)));
  await assertFails(getDoc(ref(outsider)));
  await assertFails(updateDoc(ref(b),{text:'modified'}));
  await assertFails(deleteDoc(ref(a)));
  await assertSucceeds(updateDoc(ref(b),new FieldPath('reactions',ids[1]),'❤️'));
  await assertFails(updateDoc(ref(a),new FieldPath('reactions',ids[1]),'😂'));
  await assertFails(updateDoc(ref(a),new FieldPath('reactions',ids[0]),'invalid'));
  await assertSucceeds(setDoc(doc(b,'royalChat','reply'),{...chat(ids[1]),replyTo:'first',questionId:'know-0'}));
  await assertFails(setDoc(doc(b,'royalChat','invalid'),{...chat(ids[1]),replyTo:'missing'}));
  await assertSucceeds(setDoc(doc(b,'royalChat','attachment'),{...chat(ids[1]),text:'',image:photo(ids[1]).image}));
  await assertFails(setDoc(doc(b,'royalChat','empty'),{...chat(ids[1]),text:''}));
  await assertFails(setDoc(doc(b,'royalChat','invalid-image'),{...chat(ids[1]),image:'https://example.test/file'}));
});
test('Firestore album bounds uploads and only owners can delete',async()=>{
  const ref=db=>doc(db,'royalAlbum','one');
  await assertFails(setDoc(ref(b),photo(ids[0])));
  await assertFails(setDoc(ref(a),{...photo(ids[0]),image:'data:image/svg+xml;base64,AAAAAAA'}));
  await assertFails(setDoc(ref(a),{...photo(ids[0]),image:'data:image/jpeg;base64,'+'A'.repeat(240001)}));
  await assertSucceeds(setDoc(ref(a),{...photo(ids[0]),image:'data:image/jpeg;base64,'+'A'.repeat(239976)}));
  await assertSucceeds(getDoc(ref(b)));
  await assertFails(getDoc(ref(outsider)));
  await assertFails(deleteDoc(ref(b)));
  await assertSucceeds(deleteDoc(ref(a)));
  await env.withSecurityRulesDisabled(async ctx=>setDoc(ref(ctx.firestore()),{ownerUid:ids[1],dataUrl:photo(ids[1]).image}));
  await assertFails(deleteDoc(ref(a)));
  await assertSucceeds(deleteDoc(ref(b)));
});
test('journals, favorites, and read markers enforce ownership',async()=>{
  const goal=db=>doc(db,'royalJournal','goals','entries','one');
  await assertSucceeds(setDoc(goal(a),{uid:ids[0],title:'هدف',body:'خطوة',date:'2026-12-12',done:false,createdAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(goal(b),{done:true}));
  await assertFails(updateDoc(goal(b),{title:'مالك آخر'}));
  await assertFails(deleteDoc(goal(b)));
  await assertFails(getDoc(goal(outsider)));
  const progress = db=>doc(db,'royalProfiles',ids[0],'state','progress');
  await assertSucceeds(setDoc(progress(a),{total:17}));
  assert.equal((await assertSucceeds(getDoc(progress(b)))).data().total,17);
  await assertFails(setDoc(progress(b),{total:999}));
  await assertFails(setDoc(progress(a),{total:1001}));
  await assertFails(getDoc(progress(outsider)));
  for (const [type,id,field] of [['favorites','know-0','savedAt'],['state','chat','readAt'],['daily','daily-2026-12-12','completedAt']]) {
    const ref=db=>doc(db,'royalProfiles',ids[0],type,id);
    await assertSucceeds(setDoc(ref(a),{[field]:serverTimestamp()}));
    await assertFails(getDoc(ref(b)));
    await assertFails(setDoc(ref(b),{[field]:serverTimestamp()}));
  }
});
test('future capsule content is locked for both partners and never listable',async()=>{
  const meta=db=>doc(db,'royalCapsules','future'), content=db=>doc(db,'royalCapsuleContent','future');
  const unlockAt=Timestamp.fromMillis(Date.now()+86400000);
  const body={uid:ids[0],unlockAt,body:'رسالة المستقبل'};
  await assertFails(setDoc(content(a),body));
  const batch=writeBatch(a);
  batch.set(meta(a),{uid:ids[0],title:'كبسولة',createdAt:serverTimestamp(),unlockAt});
  batch.set(content(a),body);
  await assertSucceeds(batch.commit());
  await assertSucceeds(getDoc(meta(b)));
  await assertFails(getDoc(content(a)));
  await assertFails(getDoc(content(b)));
  await env.withSecurityRulesDisabled(async ctx=>updateDoc(content(ctx.firestore()),{unlockAt:Timestamp.fromMillis(Date.now()-10000)}));
  await assertSucceeds(getDoc(content(b)));
  await assertFails(getDoc(content(outsider)));
  await assertFails(getDocs(collection(a,'royalCapsuleContent')));
});
test('email/password sign-in for both allowed accounts, wrong password, outsider and sign-out',async()=>{
  const app=initializeApp({projectId,apiKey:'demo-api-key'},'auth-test');
  const auth=getAuth(app);
  connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
  const db=getFirestore(app);
  connectFirestoreEmulator(db,'127.0.0.1',8080);
  const email=`outsider-${Date.now()}@example.test`, password='test-only-passphrase';
  try {
    assert.ok(process.env.FIREBASE_AUTH_EMULATOR_HOST);
    for (const [index,uid] of ids.entries()) {
      const address = `partner-${index}@example.test`;
      await adminAuth(admin).createUser({uid,email:address,password});
      await assert.rejects(signInWithEmailAndPassword(auth,address,'wrong-password'));
      await signInWithEmailAndPassword(auth,address,password);
      assert.equal(auth.currentUser.uid,uid);
      await assertSucceeds(getDoc(doc(db,'royalChat','first')));
      await signOut(auth);
    }
    await createUserWithEmailAndPassword(auth,email,password);
    await assertFails(getDoc(doc(db,'royalChat','first')));
    await signOut(auth);
    assert.equal(auth.currentUser,null);
  } finally { await deleteApp(app); }
});
test('latest V1 mixed answer collection can be migrated without losing answers or attachments',async()=>{
  const source = (db,uid,key)=>doc(db,'answers',uid,'questions',key);
  await env.withSecurityRulesDisabled(async context=>{
    const db=context.firestore();
    const image=photo(ids[0]).image;
    await setDoc(source(db,ids[0],'chat-legacy'),{text:'legacy',context:'ما الذي يمنحك الطاقة؟',image,updatedAt:serverTimestamp()});
    await setDoc(source(db,ids[1],'photo-legacy'),{caption:'ذكرى',image,updatedAt:serverTimestamp()});
    await setDoc(source(db,ids[0],'wish-legacy'),{text:'أمنية',updatedAt:serverTimestamp()});
    await setDoc(source(db,ids[1],'wishdone-wish-legacy'),{done:true,updatedAt:serverTimestamp()});
    await setDoc(source(db,ids[0],'mood-20261212'),{mood:'😊 سعيد',updatedAt:serverTimestamp()});
    await setDoc(source(db,ids[1],'match-0'),{choice:'على البحر',updatedAt:serverTimestamp()});
    await setDoc(source(db,ids[1],'react-know-0'),{emoji:'😍',question:'ما الذي يمنحك الطاقة؟',updatedAt:serverTimestamp()});
  });
  await assertFails(getDoc(source(b,ids[0],'chat-legacy')));
  await assertFails(setDoc(source(b,ids[1],'chat-legacy'),answer()));
  const dry = await migrate(adminFirestore(admin),false);
  assert.deepEqual(dry,{mapped:6,created:0,alreadyPresent:0,unmappedExtras:0});
  const applied = await migrate(adminFirestore(admin),true);
  assert.equal(applied.created,6);
  assert.equal((await migrate(adminFirestore(admin),true)).alreadyPresent,6);
  const messages=await assertSucceeds(getDocs(collection(b,'royalChat')));
  const legacy=messages.docs.map(doc=>doc.data()).find(data=>data.text==='legacy');
  assert.equal(legacy.questionId,'know-0');
  assert.equal(legacy.image,photo(ids[0]).image);
  const photos=await assertSucceeds(getDocs(collection(a,'royalAlbum')));
  const migrated = photos.docs.find(doc=>doc.data().caption==='ذكرى');
  await assertFails(deleteDoc(migrated.ref));
  const goals=await assertSucceeds(getDocs(collection(a,'royalJournal','goals','entries')));
  assert.equal(goals.docs.find(doc=>doc.data().title==='أمنية').data().done,true);
  const choices = (db,uid)=>doc(db,'royalCompatibility','0','choices',uid);
  await assertFails(getDoc(choices(a,ids[1])));
  await assertSucceeds(setDoc(choices(a,ids[0]),{choice:'في المنزل',updatedAt:serverTimestamp()}));
  assert.equal((await assertSucceeds(getDoc(choices(a,ids[1])))).data().choice,'على البحر');
  assert.equal((await assertSucceeds(getDoc(doc(a,'royalAnswerReactions','know-0','by',ids[1])))).data().emoji,'😍');
  await assertFails(getDoc(doc(a,'royalAnswerReactions','know-1','by',ids[1])));
  assert.equal((await assertSucceeds(getDoc(source(a,ids[0],'know-0')))).data().answer,'تجربة');
});
