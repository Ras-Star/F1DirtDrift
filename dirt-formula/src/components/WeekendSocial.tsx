import { Heart, MessageCircle, Newspaper, ChevronRight, Camera, Send, Mic, Radio, Users } from 'lucide-react';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { DriverPhoto } from './DriverPhoto';

type Post = {id: string; text: string; image: boolean; day?: string};
type Reaction = { liked?: boolean; replies?: string[] };
type Feed = {picks?:Record<string,string>; outings?:Record<string,string>; posts: Post[]; reactions: Record<string, Reaction>};
const FeedContext = createContext<{feed: Feed; update: (fn: (feed: Feed) => Feed) => void} | null>(null);

export function PostActions({id,author}: {id: string;author?:string}) {
  const channel = useContext(FeedContext);
  const [reply, setReply] = useState('');
  if (!channel) return null;
  const {feed, update} = channel;
  const state = feed.reactions[id] ?? {};
  function react(change: (current: Reaction) => Reaction) {
    update(latest => ({...latest, reactions: {...latest.reactions, [id]:change(latest.reactions[id] ?? {})}}));
  }
  return <footer className="wire-actions">
    <button type="button" aria-pressed={Boolean(state.liked)} onClick={() => react(s => ({...s,liked:!s.liked}))}><Heart size={15} fill={state.liked?'currentColor':'none'}/>{state.liked ? 'Liked' : 'Like'}</button>
    <details><summary><MessageCircle size={15}/> Replies ({(state.replies?.length ?? 0)+(author?1:0)})</summary>
      {author && <p><b>{author}</b> {pick(id,fanReplies)}</p>}
      {state.replies?.map((value,i) => <p key={i}><b>You</b> {value}</p>)}
      <form onSubmit={e => {e.preventDefault(); const text=reply.trim(); if(text){react(s => ({...s,replies:[...(s.replies ?? []),text].slice(-24)}));setReply('')}}}>
        <input aria-label="Your reply" placeholder="Write a reply" maxLength={180} value={reply} onChange={e=>setReply(e.target.value)}/>
        <button disabled={!reply.trim()}><Send size={14}/>Reply</button>
      </form>
    </details>
  </footer>;
}

const menus:Record<string,string> = {
  Uganda:'rolex wraps', Kenya:'nyama choma', Morocco:'vegetable tagine', Botswana:'seswaa', Tanzania:'chipsi mayai',
  Namibia:'kapana', Finland:'Karelian pies', Rwanda:'brochettes', Ghana:'jollof rice', Zambia:'nshima',
  Mozambique:'matapa', Italy:'arancini', Japan:'onigiri', Argentina:'empanadas', Australia:'meat pies',
  Bolivia:'saltenas', Chile:'pastel de choclo', Austria:'apple strudel', Oman:'shuwa', 'New Zealand':'pavlova',
};
const guests = ['DJ Amara Vale','film star Kai Arden','designer Nia Sato','singer Leo Maren'];

type Day = 'media' | 'practice' | 'qualifying' | 'race';
const days:Day[] = ['media','practice','qualifying','race'];
const fanReplies = [
  'Please tell my engineer this counts as a track walk.',
  'I have seen the plan. Nobody move the weather.',
  'Our secret weapon? The mechanic who labels every cable.',
  'The pit wall said "keep it tidy". They have seen my locker.',
  'I got here before the tyres. Personal best.',
  'I can confirm the steering wheel still has too many buttons.',
  'The garage playlist is under investigation.',
];
function pick(key:string, options:string[]) {
  const hash=Array.from(key).reduce((sum,ch)=>(sum*31+ch.charCodeAt(0))>>>0,7);
  return options[hash%options.length];
}

export function WireCover({day,title,headline,venue}:{day:Day;title:string;headline:string;venue:string}) {
  return <span className="wire-cover" data-day={day}>
    <span className="wire-art" aria-hidden="true"><img alt="" src={import.meta.env.BASE_URL+'portraits/paddock-wire.jpg'}/></span>
    <span className="wire-cover-copy">
      <small><Newspaper size={15}/> Paddock Wire <span>{title}</span></small>
      <strong>{headline}</strong>
      <span>{venue}</span>
    </span>
    <ChevronRight className="wire-chevron" size={22}/>
  </span>;
}

interface WireProps {
  day:Day; country:string; location:string; scope:string; name:string; venue:string;
  liveryId?:string; children:ReactNode; round:number; teammate?:string;
  rally:boolean; gridPosition:number;
}

export function WeekendSocial({scope,name,venue,liveryId,children,day,country,location,round,teammate,rally,gridPosition}:WireProps) {
  const key='df-weekend-wire:'+scope;
  const [feed,setFeed]=useState<Feed>(() => {
    try {
      const data=JSON.parse(localStorage.getItem(key) ?? 'null');
      if(Array.isArray(data?.posts) && data.reactions) return data;
    } catch { /* Storage is optional. */ }
    return {posts:[],reactions:{}};
  });
  const [text,setText]=useState('');
  const [image,setImage]=useState(true);
  const [tab,setTab]=useState('Latest');
  function update(fn:(feed:Feed)=>Feed) {
    const next=fn(feed);
    setFeed(next);
    try { localStorage.setItem(key,JSON.stringify(next)); } catch { /* Retain the in-memory feed. */ }
  }
  const dayNumber=days.indexOf(day);
  const guest=guests[(dayNumber+venue.length+round)%guests.length];
  const dish=menus[country] ?? 'local street food';
  const plans = [
    ['Meet the fans', 'Signed caps and took photos at the ' + location + ' fan zone.'],
    ['Food market', 'Tried ' + dish + ' at the market in ' + location + '.'],
    ['Style studio', 'Debuted our team colours at the paddock fashion show with ' + guest + '.'],
    ['Guest lounge', 'Welcomed ' + guest + ' to the garage and showed them around the car.'],
  ];
  const quips = {
    media:['The team asked for a natural pose. I stood next to the coffee machine.',
      'First technical question of the weekend: how do you sign a tyre without rolling it away?',
      'One fan brought a spare cap in case my first signature was off track.'],
    practice:['We found three tenths. Two were in the last corner. One was in the wrong spreadsheet.',
      'My engineer says the data looks clean. The same cannot be said for the car.',
      'Asked for more feedback. Got a twelve-page document.'],
    qualifying:['The garage is so quiet I can hear the tyre blankets thinking.',
      'One flying lap. Four warm tyres. Five people reminding me not to mess it up.',
      'My engineer told me to leave nothing on the table. There goes the last sandwich.'],
    race:['The fans have a better view of turn one than I do. Might ask them for directions.',
      'We rehearsed the start all morning. The grandstand won every time on volume.',
      'My heart rate has already done the formation lap.'],
  };
  const fanComments = {
    media:['That cap has more signatures than my mortgage.', 'My mum came for the cars. She left with a favourite mechanic.'],
    practice:['We timed the pit crew. They changed four tyres faster than I unlocked my phone.', 'My seat came with a free sample of the entire gravel trap.'],
    qualifying:['We all held our breath through the last bend. Even the guy with the air horn.', 'The timing screen turned purple and my section forgot how chairs work.'],
    race:['I paid for a seat. I have not used it once.', 'Can the stewards investigate the queue for chips? A lot of overtaking here.'],
  };
  const questions = {
    media:['What should we try first?',dish,'A fan-zone walk'],
    practice:['What should we test next?','Long-run pace','One flying lap'],
    qualifying:['Your grid prediction?','Front row','P3 or lower'],
    race:['First corner?','Go for the gap','Play it safe'],
  };
  const [question,...answers]=questions[day];
  const choice=feed.picks?.[day];
  const edition=day+':'+round+':'+venue;
  const prior=day==='race' && rally ? 'practice' : days[dayNumber-1];
  const prediction=feed.picks?.qualifying;
  const posts=feed.posts.map(post=><article key={post.id} className="wire-post">
    <header><b>{name}</b><small>{post.day ?? 'Driver'} / {venue}</small></header>
    {post.image && <div className="paddock-team-photo"><DriverPhoto player name={name} liveryId={liveryId} grid/></div>}
    <p>{post.text}</p>
    <blockquote><b>{guest}</b> {pick(post.text+post.id,[
      'Saving this for the end-of-season highlights.', 'I was there. The camera missed the best bit.',
      'Posting before the team press officer sees this. Bold.', 'This needs to go on a T-shirt.',
    ])}</blockquote>
    <PostActions id={post.id}/>
  </article>);
  return <FeedContext.Provider value={{feed,update}}>
    <nav className="wire-tabs" aria-label="Weekend feed">
      {['Latest','Teams','My posts'].map(label=><button type="button" key={label} aria-pressed={tab===label} onClick={()=>setTab(label)}>{label}</button>)}
    </nav>
    {tab==='Latest' && <div className="wire-digest">
      <article className="wire-post wire-quote">
        <header><b><Mic size={15}/> {teammate ?? guest}</b><small>Mixed zone</small></header>
        <q>{pick(edition,quips[day])}</q>
        <blockquote><b>Grandstand 4</b> {pick(edition,fanComments[day])}</blockquote>
        <PostActions id={'journal:'+day}/>
      </article>
      <article className="wire-post wire-poll">
        <header><b><Radio size={15}/> Fan vote</b><small>Round {round+1}</small></header>
        {prior && feed.outings?.[prior] && <p>Yesterday: {feed.outings[prior]}</p>}
        {prior && prior!=='qualifying' && feed.picks?.[prior] && <p>Last vote: {feed.picks[prior]}. {feed.picks[prior]===pick(prior+':'+round+':'+venue,questions[prior].slice(1))?'You and the guest agreed.':'The guest had other ideas.'}</p>}
        {day==='race' && prediction && !rally && <p>Your call: {prediction}. Starting P{gridPosition}. {(gridPosition<=2)===(prediction==='Front row')?'Called it!':'That one surprised you.'}</p>}
        <h3>{question}</h3>
        {answers.map(answer=><button type="button" key={answer} aria-pressed={choice===answer} disabled={Boolean(choice)}
          onClick={()=>update(s=>({...s,picks:{...s.picks,[day]:answer}}))}>{answer}</button>)}
        {choice && <p>{day==='qualifying'?'Your prediction is in. See you on the grid.':guest+' picked '+pick(edition,answers)+'.'}</p>}
      </article>
      <section className="wire-outing">
        <small><Users size={15}/> Off duty / {location}</small>
        <h3>{guest} visits the Paddock Club</h3>
        {feed.outings?.[day] ? <p>{feed.outings[day]}</p> : <div className="wire-tabs">
          {plans.map(([label,body])=><button type="button" key={label} onClick={()=>{
            const post={id:'outing:'+day,text:body,image:true,day};
            update(s=>({...s,outings:{...s.outings,[day]:body},posts:[post,...s.posts].slice(0,32)}));
          }}>{label}</button>)}
        </div>}
      </section>
    </div>}
    {tab!=='Teams' && <>
      <form className="wire-compose" onSubmit={event=>{
        event.preventDefault();
        const body=text.trim();
        if(!body)return;
        const post={id:crypto.randomUUID(),text:body,image,day};
        update(s=>({...s,posts:[post,...s.posts].slice(0,32)}));
        setText('');
      }}>
        <input aria-label="Weekend update" placeholder={'Post from '+venue} value={text} maxLength={240} onChange={e=>setText(e.target.value)}/>
        <label><input type="checkbox" checked={image} onChange={e=>setImage(e.target.checked)}/><Camera size={15}/> Team photo</label>
        <button disabled={!text.trim()}>Post</button>
      </form>
      {posts}
      {tab==='My posts' && !posts.length && <p>No posts yet. Share a thought or visit the fan zone.</p>}
    </>}
    {tab==='Teams' && children}
  </FeedContext.Provider>;
}
