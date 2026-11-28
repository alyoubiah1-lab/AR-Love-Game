import {initializeApp,applicationDefault} from 'firebase-admin/app';
import {FieldPath,getFirestore,Timestamp} from 'firebase-admin/firestore';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {ids} from '../identity.mjs';
import {questions} from '../questions.mjs';
import {compatibilityRounds} from '../games.mjs';

const prompts = new Map();
for (const question of questions) {
  if (!prompts.has(question.text)) prompts.set(question.text,question.id);
}
const questionIds = new Set(questions.map(item=>item.id));
const jpeg = value => typeof value === 'string' && value.length < 800000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(value);
const clock = value => Number.isFinite(value?.toMillis?.()) ? value : Timestamp.fromMillis(0);
const dateOf = value => new Date(value.toMillis()+10800000).toISOString().slice(0,10);
const text = (value,max) => typeof value === 'string' ? value.slice(0,max) : '';
const digest = (uid,key) => 'legacy-'+createHash('sha256').update(uid+'\n'+key).digest('hex').slice(0,32);

export function legacyTarget(uid,key,data,wishesDone) {
  const id = digest(uid,key), createdAt = clock(data.updatedAt), date = dateOf(createdAt);
  if (key.startsWith('chat-')) {
    const message = text(data.text,5000), context = text(data.context,1000), image = jpeg(data.image) ? data.image : '';
    if (!message && !image) return null;
    return [`royalChat/${id}`,{uid,createdAt,text:message,replyTo:'',questionId:prompts.get(context)||'',
      ...(context?{context}:{}),...(image?{image}:{})}];
  }
  if (key.startsWith('photo-') && jpeg(data.image)) {
    return [`royalAlbum/${id}`,{uid,createdAt,date,caption:text(data.caption,500),image:data.image}];
  }
  if (/^mood-\d{8}$/.test(key) && text(data.mood,120)) {
    const recordedDate = key.slice(5).replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
    return [`royalJournal/mood/entries/${id}`,{uid,createdAt,date:recordedDate,title:text(data.mood,120),body:'',done:false}];
  }
  if (key.startsWith('wish-') && text(data.text,120)) {
    return [`royalJournal/goals/entries/${id}`,{uid,createdAt,date,title:text(data.text,120),
      body:String(data.text).length>120 ? text(data.text,4000) : '',done:wishesDone.has(key)}];
  }
  if (/^match-[0-4]$/.test(key)) {
    const index = key.slice(6);
    const [,a,b] = compatibilityRounds[Number(index)];
    if ([a,b].includes(data.choice)) {
      return [`royalCompatibility/${index}/choices/${uid}`,{choice:data.choice,updatedAt:createdAt}];
    }
  }
  if (key.startsWith('react-') && questionIds.has(key.slice(6)) && ['❤️','😍','🤝','🥰'].includes(data.emoji)) {
    return [`royalAnswerReactions/${key.slice(6)}/by/${uid}`,{emoji:data.emoji}];
  }
  return null;
}

export async function migrate(db,apply) {
  const counters={mapped:0,created:0,alreadyPresent:0,unmappedExtras:0};
  const done = new Set();
  const legacyPrefixes = ['chat-','photo-','mood-','wish-','match-','react-'];
  const source = uid => db.collection('answers').doc(uid).collection('questions');
  async function scan(uid,prefix,visit) {
    let cursor;
    for (;;) {
      let page = source(uid).orderBy(FieldPath.documentId()).endBefore(prefix+'\uf8ff').limit(30);
      page = cursor ? page.startAfter(cursor) : page.startAt(prefix);
      const snap = await page.get();
      for (const doc of snap.docs) await visit(doc.id,doc.data());
      if (snap.size<30) break;
      cursor = snap.docs.at(-1);
    }
  }
  for (const uid of ids) {
    await scan(uid,'wishdone-',(key,data)=>{if (data.done===true) done.add(key.slice(9));});
  }
  for (const uid of ids) {
    for (const prefix of legacyPrefixes) await scan(uid,prefix,async(key,data)=>{
      const target=legacyTarget(uid,key,data,done);
      if (!target) {counters.unmappedExtras++;return;}
      counters.mapped++;
      if (!apply) return;
      const [path,value]=target;
      try { await db.doc(path).create(value); counters.created++; }
      catch (error) {
        if (error.code===6) counters.alreadyPresent++;
        else throw error;
      }
    });
  }
  return counters;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), projectId = args[args.indexOf('--project')+1];
  const expected = process.env.FIRESTORE_EMULATOR_HOST ? 'demo-ar-royal' : 'aub---rj';
  if (!args.includes('--project') || projectId!==expected || args.some(arg=>!['--project','--apply',expected].includes(arg))) {
    console.error(`Usage: node scripts/migrate-legacy.mjs --project ${expected} [--apply]`);
    process.exitCode=1;
  } else {
    try {
      const app=initializeApp({projectId,...(process.env.FIRESTORE_EMULATOR_HOST?{}:{credential:applicationDefault()})});
      const apply=args.includes('--apply');
      console.log(JSON.stringify({apply,...await migrate(getFirestore(app),apply)}));
    } catch (error) {
      console.error('Migration failed. Code:', /^[-\w/]+$/.test(String(error.code)) ? error.code : 'unknown');
      process.exitCode=1;
    }
  }
}
