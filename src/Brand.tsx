/** Product mark from the Meno app board; separate from Meno Corp's M ribbon. */
export function Mark({size=36}:{size?:number}){
  return <img className="brand-mark" src="/brand/meno-product-mark-colour.svg" width={size} height={Math.round(size*167/188)} alt="" aria-hidden="true"/>;
}
export function CompanyMark({size=30}:{size?:number}){
  return <img src="/brand/menocorp-mark-colour.svg" width={size} height={Math.round(size*224/372)} alt="" aria-hidden="true"/>;
}
export function Wordmark(){
  return <span className="wordmark"><Mark/><b>Meno</b></span>;
}
/** Abstract motion companion. It is separate from the approved Meno product mark. */
export function MenoSignal(){
  return <span className="meno-signal" aria-hidden="true"><svg viewBox="0 0 96 96" fill="none"><circle className="signal-ring" cx="48" cy="48" r="37" stroke="currentColor" strokeOpacity=".4"/><circle className="signal-orbit" cx="48" cy="48" r="27" stroke="currentColor" strokeOpacity=".75" strokeDasharray="72 100"/><path className="signal-core" d="M48 25 70 48 48 71 26 48Z" fill="#005ef7" stroke="#9bd5ff" strokeWidth="2"/><path d="M48 33 62 48 48 63 34 48Z" fill="#e4f4ff" fillOpacity=".9"/><circle cx="48" cy="48" r="5" fill="#005ef7"/></svg></span>;
}
export function EffectImage({look='studio',className=''}:{look?:string;className?:string}){
  return <div role="img" aria-label={`${look} illustrative effect portrait`} className={`effect-image effect-image-${look} ${className}`}/>;
}
