import {node,button,group,label,form,select,dateKey} from './ui.mjs';
import {questions} from './questions.mjs';
import {openJournal} from './journal.mjs';

export const gameNames = {
  tic:'إكس أو', memory:'بطاقات الذاكرة', wheel:'عجلة الحظ', truth:'صراحة أو جرأة',
  rather:'لو خيّروك', know:'كم تعرفني؟', compatibility:'اختبار التوافق', guess:'خمّن إجابتي',
  rock:'حجر ورقة مقص', romance:'تحديات رومانسية', emoji:'خمّن من الرموز', word:'خمّن الكلمة',
  sentence:'أكمل الجملة', lies:'حقيقتان وكذبة', daily:'تحدي اليوم', quick:'تساؤلات سريعة',
  goals:'أهداف مشتركة', trip:'رحلة الأحلام', trivia:'مسابقة الثنائي', bingo:'بينغو الحب'
};
const pick = items => items[Math.floor(Math.random()*items.length)];
const shuffle = items => {
  const copy = [...items];
  for (let i=copy.length-1;i>0;i--) {
    const j = Math.floor(Math.random()*(i+1));
    [copy[i],copy[j]] = [copy[j],copy[i]];
  }
  return copy;
};
const wins = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const romantic = ['اكتب رسالة من ثلاث جمل تشكر فيها شريكك على تفصيل صغير.',
  'اختارا أغنية تصف يومكما واستمعا إليها معًا.','أعدّا مشروبًا يذكركما بلقاء جميل.',
  'اختارا صورة قديمة واحكيا ما لا يظهر فيها.','خططا لموعد منزلي بلا هواتف.','أكملا معًا قائمة بثلاث أمنيات لهذا الشهر.'];
const choices = [
  ['قهوة مع شروق الشمس','عشاء على ضوء الشموع'],['رحلة بحرية','رحلة إلى الجبال'],
  ['رسالة بخط اليد','أغنية مهداة'],['حفل صغير مع الأهل','احتفال كبير مع الأصدقاء'],
  ['طبخ وصفة جديدة','العودة إلى مطعمنا المفضل']
];

export function openGames(box,ctx) {
  const game = select(gameNames,{ariaLabel:'اختيار اللعبة'});
  const area = group('stack');
  let clean;
  ctx.viewStops.push(()=>clean?.());
  box.append(group('stack',game,area));
  function start() {
    clean?.();
    area.replaceChildren();
    clean = play[game.value](area,ctx);
  }
  game.onchange = start;
  start();
}
function board(n) {
  const el = group('board');
  el.style.setProperty('--columns',n);
  el.dir = 'ltr';
  return el;
}
function tic(area) {
  let cells, turn;
  const status = node('p'), grid = board(3);
  function reset(){ cells=Array(9).fill(''); turn='×'; render(); }
  function render() {
    const win = wins.some(line=>line.every(i=>cells[i]===turn));
    const end = win || cells.every(Boolean);
    status.textContent = win ? `الفائز ${turn}` : end ? 'تعادل!' : `الدور: ${turn}`;
    grid.replaceChildren(...cells.map((value,i)=>button(value||'·',()=>{
      cells[i]=turn;
      if (!wins.some(line=>line.every(i=>cells[i]===turn))) turn = turn==='×'?'○':'×';
      render();
    },{disabled:end||!!value,ariaLabel:`خانة ${i+1} ${value}`})));
  }
  area.append(status,grid,button('جولة جديدة',reset)); reset();
}
function memory(area) {
  let cards, shown, matched, moves, timer;
  const grid = board(4), status = node('p');
  function reset() {
    clearTimeout(timer);
    cards=shuffle(['🌹','🌙','👑','💌','🌹','🌙','👑','💌']);
    shown=[]; matched=new Set(); moves=0; render();
  }
  function render() {
    status.textContent = matched.size===cards.length ? `اكتملت البطاقات في ${moves} محاولات.` : `المحاولات: ${moves}`;
    grid.replaceChildren(...cards.map((card,i)=>button(shown.includes(i)||matched.has(i)?card:'؟',()=>{
      shown.push(i);
      if (shown.length===2) {
        moves++;
        if (cards[shown[0]]===cards[shown[1]]) { shown.forEach(index=>matched.add(index));shown=[]; }
        else timer=setTimeout(()=>{shown=[];render();},800);
      }
      render();
    },{disabled:shown.length===2||shown.includes(i)||matched.has(i),ariaLabel:`بطاقة ${i+1}`})));
  }
  area.append(status,grid,button('إعادة الخلط',reset)); reset();
  return ()=>clearTimeout(timer);
}
function draw(area,items,labelText) {
  const deck = shuffle(items), result = node('p'), done = button('أنجزناها',()=>{
    done.disabled=true; done.textContent='تم الإنجاز ✓';
  },{hidden:true});
  let i=0;
  area.append(button(labelText,()=>{
    result.textContent=deck[i++%deck.length];
    done.hidden=false; done.disabled=false; done.textContent='أنجزناها';
  }),result,done);
}
function quiz(area,items) {
  let index=0, score=0;
  function render() {
    area.replaceChildren();
    if (index===items.length) {
      area.append(node('p',`النتيجة: ${score} / ${items.length}`),button('العب مجددًا',()=>{index=score=0;render();}));
      return;
    }
    const [prompt,options,answer] = items[index];
    const outcome=node('p'), next=button('التالي',()=>{index++;render();},{hidden:true});
    const buttons=options.map((value,i)=>button(value,()=>{
      score += Number(i===answer);
      outcome.textContent = i===answer ? 'إجابة صحيحة!' : `الإجابة: ${options[answer]}`;
      buttons.forEach(control=>control.disabled=true);
      next.hidden=false;
    }));
    area.append(node('h3',prompt),group('bar',...buttons),outcome,next);
  }
  render();
}
function secretRounds(area,rounds,compare,copy) {
  let index=0, score=0;
  function render() {
    area.replaceChildren();
    if (index===rounds.length) {
      area.append(node('p',`${copy.result}: ${score} / ${rounds.length}`),button('جولة جديدة',()=>{index=score=0;render();}));
      return;
    }
    const [prompt,options] = rounds[index];
    area.append(node('h3',prompt));
    let first;
    function stage(labelText,action) {
      const control = options ? select(Object.fromEntries(options.map(item=>[item,item])),{name:'value'}) :
        node('input',null,{name:'value',maxLength:160,required:true});
      const editor = form(data=>{
        const answer=String(data.get('value')).trim();
        if (answer) action(answer);
      },label(labelText,control));
      editor.querySelector('button').textContent='تأكيد';
      area.append(editor);
      return editor;
    }
    const initial = stage(copy.first,value=>{
      first=value; initial.remove();
      const handoff=button('جاهز للمتابعة',()=>{
        handoff.remove();
        const second=stage(copy.second,choice=>{
          second.remove();
          const outcome=compare(first,choice);
          score += Number(outcome.point);
          area.append(node('p',outcome.text + ` · ${first} / ${choice}`),button('التالي',()=>{index++;render();}));
        });
      });
      area.append(handoff);
    });
  }
  render();
}
const match = (first,second)=> {
  const normalize = text=>text.normalize('NFKC').replace(/[\u064B-\u065F\u0640]/g,'').toLowerCase();
  const point = normalize(first)===normalize(second);
  return {point,text:point?'تطابقت الإجابتان!':'إجابتان مختلفتان'};
};
const guessCopy={first:'صاحب الدور: اكتب إجابتك بعيدًا عن نظر شريكك',second:'الشريك: خمّن الإجابة',result:'التخمينات الصحيحة'};
export const compatibilityRounds = [
  ['موعدنا المثالي؟','على البحر','في المنزل'],['هدية مفاجئة؟','ورد','رسالة حب'],
  ['رحلتنا؟','جبال','شاطئ'],['سهرتنا؟','فيلم','حديث طويل'],['فطورنا؟','قهوة','شاي']
];
function sharedCompatibility(area,ctx) {
  const {fs} = ctx, gameStops = [], game = group('stack');
  const round = select(Object.fromEntries(compatibilityRounds.map(([title],i)=>[i,title])),{ariaLabel:'جولة التوافق'});
  const status = node('p'), options = group('bar');
  let partnerStop, ownStop;
  function open() {
    ownStop?.(); partnerStop?.(); partnerStop = undefined;
    const key = round.value, [,a,b] = compatibilityRounds[Number(key)];
    const ownRef = ctx.doc('royalCompatibility',key,'choices',ctx.uid);
    const partnerRef = ctx.doc('royalCompatibility',key,'choices',ctx.other);
    status.textContent = 'اختارا في وقتكما من حسابيكما. تظهر النتيجة بعد الاختيارين.';
    options.replaceChildren(...[a,b].map(choice=>button(choice,()=>ctx.run(()=>fs.setDoc(ownRef,{choice,updatedAt:fs.serverTimestamp()})),
      {disabled:true})));
    ownStop = fs.onSnapshot(ownRef,{includeMetadataChanges:true},snap=>{
      if (key!==round.value) return;
      const mine = snap.data()?.choice;
      Array.from(options.children).forEach(control=>{
        control.disabled = !!mine;
        control.setAttribute('aria-pressed',String(control.textContent===mine));
      });
      if (!mine || snap.metadata.hasPendingWrites || partnerStop) return;
      partnerStop = fs.onSnapshot(partnerRef,other=>{
        if (key!==round.value) return;
        const theirs = other.data()?.choice;
        status.textContent = theirs ? `${match(mine,theirs).text} · ${mine} / ${theirs}` : 'تم اختيارك. بانتظار الشريك.';
      },error=>ctx.run(()=>Promise.reject(error)));
    },error=>ctx.run(()=>Promise.reject(error)));
  }
  round.onchange = open;
  game.append(round,options,status);
  area.append(game);
  open();
  gameStops.push(()=>{ownStop?.();partnerStop?.();});
  return ()=>gameStops.forEach(stop=>stop());
}

function sharedGame(area,ctx,section) {
  const start = ctx.viewStops.length;
  openJournal(area,ctx,section);
  const stops = ctx.viewStops.splice(start);
  return () => stops.forEach(stop=>stop());
}
const play = {
  tic,memory,
  wheel(area) {
    const wheel=group('wheel',node('span','♥')), result=node('p');
    let angle=0;
    area.append(wheel,button('تدوير العجلة',()=>{
      const slice = Math.floor(Math.random()*romantic.length), degrees=360/romantic.length;
      const target=(360-(slice+.5)*degrees)%360;
      angle+=1080+(target-angle%360+360)%360;
      wheel.style.transform=`rotate(${angle}deg)`;
      result.textContent=romantic[slice];
    }),result);
  },
  truth(area) {
    const result=node('p');
    area.append(group('bar',button('صراحة',()=>{result.textContent=pick(['ما أكثر لحظة شعرت فيها بقربنا؟','ما عادة لطيفة لاحظتها فيّ أول مرة؟','أي حلم تتردد في الحديث عنه؟']);}),
      button('جرأة',()=>{result.textContent=pick(romantic);})),result);
  },
  rather(area) {
    let index=0;
    function render() {
      area.replaceChildren(node('p','اختارا بين الخيارين وتحدثا عن السبب.'));
      for (const choice of choices[index]) area.append(button(choice,()=>{
        result.textContent=`اخترتما: ${choice}`; result.hidden=false;
      }));
      const result=node('p',null,{hidden:true});
      area.append(result,button('اختيار جديد',()=>{index=(index+1)%choices.length;render();}));
    }
    render();
  },
  know: area=>secretRounds(area,[['ما مشروبي المفضل؟',['شاي','قهوة','عصير']],['كيف أفضل قضاء أمسية هادئة؟',['فيلم','قراءة','مشي']],['ما الهدية التي تسعدني أكثر؟',['رسالة','ورد','تجربة مشتركة']]],match,guessCopy),
  compatibility: sharedCompatibility,
  guess: area=>secretRounds(area,shuffle(questions.filter(q=>q.category==='love')).slice(0,3).map(q=>[q.text]),match,guessCopy),
  rock: area=>secretRounds(area,Array.from({length:3},()=>['اختيار سري',['حجر','ورقة','مقص']]),(a,b)=>{
    const point = {حجر:'مقص',ورقة:'حجر',مقص:'ورقة'}[a]===b;
    return {point,text:a===b?'تعادل':point?'فاز اللاعب الأول':'فاز اللاعب الثاني'};
  },{first:'اختيار اللاعب الأول',second:'اختيار اللاعب الثاني',result:'جولات فاز بها اللاعب الأول'}),
  romance: area=>draw(area,romantic,'اسحب تحديًا'),
  emoji: area=>quiz(area,[['☔☕📚',['أمسية مطرية','يوم على الشاطئ','حفلة زفاف'],0],['✈️🗼🥐',['روما','باريس','مدريد'],1],['🌙🍿🎬',['تمرين صباحي','فطور','سهرة أفلام'],2]]),
  word(area) {
    const words=['ذكرى','وردة','سعادة','قهوة','تذكرة'];
    let target=pick(words), guessed=new Set(), misses=0;
    const grid=group('bar'), result=node('h3'), status=node('p');
    function render() {
      const done=[...target].every(letter=>guessed.has(letter));
      result.textContent=[...target].map(letter=>guessed.has(letter)||misses===6?letter:'ـ').join(' ');
      status.textContent=done?'أحسنتما!':misses===6?'انتهت المحاولات':`المحاولات المتبقية: ${6-misses}`;
      grid.replaceChildren(...[...'ابتثجحخدذرزسشصضطظعغفقكلمنهويأةى'].map(letter=>button(letter,()=>{
        guessed.add(letter);if(!target.includes(letter)) misses++;render();
      },{disabled:done||misses===6||guessed.has(letter)})));
    }
    area.append(result,status,grid,button('كلمة جديدة',()=>{target=pick(words.filter(word=>word!==target));guessed.clear();misses=0;render();}));render();
  },
  sentence(area) {
    const starters=['أحب فيك حين…','أكثر مكان يذكرني بنا…','بعد خمس سنوات أريد أن…','عرفت أنك قريب مني عندما…'];
    let index=0;
    const prompt=node('h3',starters[index]), answers=group('stack');
    const editor=form(data=>{
      const value=String(data.get('ending')).trim();
      if (!value) return;
      answers.append(node('p',`${prompt.textContent} ${value}`));editor.reset();
    },label('أكملها بطريقتك',node('input',null,{name:'ending',maxLength:300,required:true})));
    area.append(prompt,editor,answers,button('بداية أخرى',()=>{prompt.textContent=starters[++index%starters.length];}));
  },
  lies(area) {
    const editor=form(data=>{
      const options=['a','b','c'].map(key=>String(data.get(key)).trim());
      if (options.some(value=>!value)||new Set(options).size!==3) return area.querySelector('[role=status]').textContent='اكتب ثلاث عبارات مختلفة.';
      const lie=options[Number(data.get('lie'))], shuffled=shuffle(options);
      quiz(area,[['أي العبارات التالية كذبة؟',shuffled,shuffled.indexOf(lie)]]);
      area.append(button('اكتب عبارات جديدة',()=>{area.replaceChildren();play.lies(area);}));
    },...['a','b','c'].map((name,i)=>label(`العبارة ${i+1}`,node('input',null,{name,required:true,maxLength:150}))),
    label('العبارة الكاذبة',select({0:'الأولى',1:'الثانية',2:'الثالثة'},{name:'lie'})));
    area.append(editor,node('p',null,{role:'status'}));
  },
  daily(area,ctx) {
    const day=dateKey(), challenge=romantic[(Date.parse(day)/86400000)%romantic.length];
    const key=`daily-${day}`, ref=ctx.doc('royalProfiles',ctx.uid,'daily',key);
    const done=button('سجّل إتمام التحدي',()=>ctx.run(()=>ctx.fs.setDoc(ref,{completedAt:ctx.fs.serverTimestamp()})),{disabled:true});
    area.append(node('p',challenge),done);
    return ctx.listen(ref,snap=>{done.disabled=snap.exists();done.textContent=snap.exists()?'اكتمل تحدي اليوم ✓':'سجّل إتمام التحدي';});
  },
  quick(area) {
    const status=node('h3','أجيبا عن أكبر عدد خلال ٣٠ ثانية.'), result=node('p');
    let timer, end, count=0;
    const next=button('أجبنا · التالي',()=>{count++;status.textContent=pick(questions).text;},{disabled:true});
    const start=button('ابدأ الجولة',()=>{
      end=Date.now()+30000;count=0;next.disabled=false;start.disabled=true;status.textContent=pick(questions).text;
      function tick(){
        const left=Math.max(0,Math.ceil((end-Date.now())/1000));
        result.textContent=left?`${left} ثانية · ${count} إجابات`:`النتيجة: ${count} إجابات`;
        if (!left) {clearInterval(timer);start.disabled=false;next.disabled=true;}
      }
      tick();timer=setInterval(tick,200);
    });
    area.append(status,start,next,result);
    return ()=>clearInterval(timer);
  },
  goals:(area,ctx)=>{area.append(node('p','اختارا هدفًا لهذا الأسبوع واكتبا أول خطوة. أتماه معًا في قائمة أهدافكما.'));return sharedGame(area,ctx,'goals');},
  trip:(area,ctx)=>{area.append(node('p','اختارا وجهة واكتبا برنامج يوم واحد، ثم علّما الخطة مكتملة عندما تتفقان عليها.'));return sharedGame(area,ctx,'dreams');},
  trivia:area=>quiz(area,[['متى يوم الزفاف؟',['١٠ ديسمبر ٢٠٢٦','١٢ ديسمبر ٢٠٢٦','١٤ ديسمبر ٢٠٢٦'],1],
    ['ما عنواننا؟',['عمرين بقلب واحد','ألف ليلة وليلة','قلوب بعيدة'],0],['كم تساؤلًا في رويال ٢؟',['٤٠٠','٨٠٠','١٠٠٠'],2]]),
  bingo(area) {
    const items=shuffle(['قلنا شكرًا','التقطنا صورة','مشينا معًا','ضحكنا كثيرًا','استمعنا لأغنية','أعددنا قهوة','خططنا لرحلة','شاركنا ذكرى','كتبنا رسالة']);
    const selected=new Set(), grid=board(3), result=node('p','اختارا ما فعلتماه معًا.');
    area.append(grid,result,button('إعادة اللوحة',()=>{selected.clear();render();}));
    function render() {
      grid.dir='rtl';
      grid.replaceChildren(...items.map((item,i)=>{
        const control=button(item,()=>{if(!selected.delete(i)) selected.add(i);render();});
        control.setAttribute('aria-pressed',String(selected.has(i)));return control;
      }));
      result.textContent=wins.some(line=>line.every(i=>selected.has(i)))?'بينغو! اكتمل صف.':`${selected.size} / 9 لحظات`;
    }
    render();
  }
};
