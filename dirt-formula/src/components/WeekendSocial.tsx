import { createContext, useContext, useState, type ReactNode } from 'react';
import { DriverPhoto } from './DriverPhoto';

type Post = {id: string; text: string; image: boolean};
type Reaction = { liked?: boolean; replies?: string[] };
type Feed = {outings?:Record<string,string>; posts: Post[]; reactions: Record<string, Reaction>};
const FeedContext = createContext<{feed: Feed; update: (fn: (feed: Feed) => Feed) => void} | null>(null);

export function PostActions({id}: {id: string}) {
  const channel = useContext(FeedContext);
  const [reply, setReply] = useState('');
  if (!channel) return null;
  const {feed, update} = channel;
  const state = feed.reactions[id] ?? {};
  function react(change: (current: Reaction) => Reaction) {
    update(latest => ({...latest, reactions: {...latest.reactions, [id]:change(latest.reactions[id] ?? {})}}));
  }
  return <footer className="wire-actions">
    <button type="button" aria-pressed={Boolean(state.liked)} onClick={() => react(s => ({...s,liked:!s.liked}))}>{state.liked ? 'Liked' : 'Like'}</button>
    <details><summary>Replies ({state.replies?.length ?? 0})</summary>
      {state.replies?.map((value,i) => <p key={i}><b>You</b> {value}</p>)}
      <form onSubmit={e => {e.preventDefault(); const text=reply.trim(); if(text){react(s => ({...s,replies:[...(s.replies ?? []),text].slice(-24)}));setReply('')}}}>
        <input aria-label="Your reply" placeholder="Write a reply" maxLength={180} value={reply} onChange={e=>setReply(e.target.value)}/>
        <button disabled={!reply.trim()}>Reply</button>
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

export function WeekendSocial({scope,name,venue,liveryId,children,day,country,location}: {day:string;country:string;location:string;scope:string;name:string;venue:string;liveryId?:string;children:ReactNode}) {
  const key='df-weekend-wire:'+scope;
  const [feed,setFeed]=useState<Feed>(() => {
    try {const data=JSON.parse(localStorage.getItem(key) ?? 'null');if(Array.isArray(data?.posts) && data.reactions) return data;} catch { /* Private browsing can disable storage. */ }
    return {posts:[],reactions:{}};
  });
  const [text,setText]=useState('');
  const [image,setImage]=useState(true);
  const [mine,setMine]=useState(false);
  function update(fn:(feed:Feed)=>Feed) {
    setFeed(previous=>{const next=fn(previous);try {localStorage.setItem(key,JSON.stringify(next))} catch { /* Keep this session usable. */ }return next;});
  }
  const dayNumber = ['media','practice','qualifying','race'].indexOf(day);
  const guest = guests[(dayNumber + venue.length) % guests.length];
  const plans = [
    ['Meet the fans', 'Signed caps and took photos at the ' + location + ' fan zone.'],
    ['Food market', 'Tried ' + (menus[country] ?? 'local street food') + ' at the market in ' + location + '.'],
    ['Style studio', 'Debuted our team colours at the paddock fashion show with ' + guest + '.'],
    ['Guest lounge', 'Welcomed ' + guest + ' to the garage and showed them around the car.'],
  ];
  return <FeedContext.Provider value={{feed,update}}>
    <section className="wire-outing">
      <small>{country} / {day} / Off duty</small>
      <h3>{location}</h3>
      <p>Guest appearance: {guest} at the Paddock Club</p>
      {feed.outings?.[day] ? <p>{feed.outings[day]}</p> : <div className="wire-tabs">
        {plans.map(([label,body])=><button type="button" key={label} onClick={()=>{
          const post={id:'outing:'+day,text:body,image:true};
          update(s=>({...s,outings:{...s.outings,[day]:body},posts:[post,...s.posts].slice(0,32)}));
        }}>{label}</button>)}
      </div>}
    </section>
    <nav className="wire-tabs" aria-label="Weekend feed"><button aria-pressed={!mine} onClick={()=>setMine(false)}>Paddock</button><button aria-pressed={mine} onClick={()=>setMine(true)}>My posts</button></nav>
    <form className="wire-compose" onSubmit={event=>{event.preventDefault();const body=text.trim();if(!body)return;
      const post={id:crypto.randomUUID(),text:body,image};update(s=>({...s,posts:[post,...s.posts].slice(0,32)}));setText('')}}>
      <input aria-label="Weekend update" placeholder={'Post from '+venue} value={text} maxLength={240} onChange={e=>setText(e.target.value)}/>
      <label><input type="checkbox" checked={image} onChange={e=>setImage(e.target.checked)}/> Team photo</label>
      <button disabled={!text.trim()}>Post</button>
    </form>
    {feed.posts.map(post=><article key={post.id} className="wire-post"><header><b>{name}</b><small>Driver / {venue}</small></header>
      {post.image && <div className="paddock-team-photo"><DriverPhoto player name={name} liveryId={liveryId} grid/></div>}<p>{post.text}</p><PostActions id={post.id}/></article>)}
    {!mine && children}{mine && !feed.posts.length && <p>No driver updates yet.</p>}
  </FeedContext.Provider>;
}
