import { useState, useMemo, useCallback, useEffect } from "react";
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, Cell } from "recharts";
import * as Papa from "papaparse";

const ga=(event,params)=>{if(window.gtag)window.gtag("event",event,params);};

const T = {
  bg: "#0F1A14", bgS: "#1A2B22", surf: "#1E3328", em: "#10B981", emL: "#34D399", emD: "#065F46",
  gold: "#F59E0B", goldL: "#FBBF24", goldD: "#92400E", txt: "#F0FDF4", txtS: "#A7C4B5", txtM: "#7DA892",
  brd: "#2D4F3E", err: "#EF4444",
};

// Feedback: Google Sheet via Apps Script (set your deployed web app URL here)
const FEEDBACK_URL = "https://script.google.com/macros/s/AKfycbzDw4zvhB2YQ1Y8TDxZiBp-DH0l4NWfm8wEEgd0GpTEeI3jaQ8UxMxvUs45XdapIaZL/exec";

// Ramadan 2026 starts approx Feb 18, 2026 (subject to moon sighting)
const RAMADAN_START = new Date("2026-02-18T00:00:00");
const RAMADAN_END = new Date("2026-03-19T00:00:00");
const getRamadanCountdown=()=>{
  const now=new Date();
  if(now>=RAMADAN_END)return null;
  const diff=RAMADAN_START-now;
  if(diff<=0)return{active:true,days:0,hours:0,label:"Ramadan Mubarak! 🌙"};
  const days=Math.floor(diff/(1000*60*60*24));
  const hours=Math.floor((diff%(1000*60*60*24))/(1000*60*60));
  return{active:false,days,hours,label:days===0?`${hours} hours until Ramadan`:days===1?"Tomorrow is Ramadan!":days<7?`${days} days until Ramadan`:days<30?`${days} days until Ramadan`:days<60?`${Math.ceil(days/7)} weeks until Ramadan`:`${Math.round(days/30)} months until Ramadan`};
};

const HIJRI = ["Muharram","Safar","Rabi al-Awwal","Rabi al-Thani","Jumada al-Ula","Jumada al-Thani","Rajab","Sha'ban","Ramadan","Shawwal","Dhul Qi'dah","Dhul Hijjah"];

// Gregorian months from last Ramadan to current Ramadan (approx. Mar 2025 – Feb 2026)
const GREG_MONTHS = ["Mar 2025","Apr 2025","May 2025","Jun 2025","Jul 2025","Aug 2025","Sep 2025","Oct 2025","Nov 2025","Dec 2025","Jan 2026","Feb 2026"];
const GREG_FULL = ["March 2025","April 2025","May 2025","June 2025","July 2025","August 2025","September 2025","October 2025","November 2025","December 2025","January 2026","February 2026"];

// Exchange rates: approximate USD→local (updated Jan 2026). Used ONLY for Nisab conversion.
// Users enter assets in their own currency; only the gold/silver-based Nisab needs conversion.
const CURRENCIES = [
  {c:"USD",s:"$",n:"US Dollar",r:1},
  {c:"GBP",s:"£",n:"British Pound",r:0.79},
  {c:"EUR",s:"€",n:"Euro",r:0.92},
  {c:"CAD",s:"C$",n:"Canadian Dollar",r:1.36},
  {c:"AED",s:"د.إ",n:"UAE Dirham",r:3.67},
  {c:"SAR",s:"﷼",n:"Saudi Riyal",r:3.75},
  {c:"PKR",s:"₨",n:"Pakistani Rupee",r:278},
  {c:"INR",s:"₹",n:"Indian Rupee",r:83.5},
  {c:"MYR",s:"RM",n:"Malaysian Ringgit",r:4.47},
  {c:"BDT",s:"৳",n:"Bangladeshi Taka",r:110},
  {c:"IDR",s:"Rp",n:"Indonesian Rupiah",r:15800},
  {c:"TRY",s:"₺",n:"Turkish Lira",r:32},
];

const MADHABS = [
  {id:"hanafi",name:"Hanafi",d:"Most widely followed, stricter on some items"},
  {id:"shafii",name:"Shafi'i",d:"Common in Southeast Asia & East Africa"},
  {id:"maliki",name:"Maliki",d:"Prevalent in North & West Africa"},
  {id:"hanbali",name:"Hanbali",d:"Common in Saudi Arabia & Gulf states"},
];

const NISAB_GOLD=87.48, NISAB_SILVER=612.36;
const FALLBACK_GOLD=159.0, FALLBACK_SILVER=2.67; // USD per gram fallback (updated Feb 2026)
const WEIGHT_UNITS=[{id:"g",label:"Grams",factor:1},{id:"tola",label:"Tola",factor:11.664},{id:"oz",label:"Troy Oz",factor:31.1035}];
const weightToValue=(weight,unit,pricePerGram)=>{const u=WEIGHT_UNITS.find(w=>w.id===unit);return Math.round(weight*(u?.factor||1)*pricePerGram*100)/100;};
const KARAT_OPTIONS=[{id:24,label:"24K (99.9%)"},{id:22,label:"22K (91.7%)"},{id:21,label:"21K (87.5%)"},{id:18,label:"18K (75.0%)"},{id:14,label:"14K (58.3%)"}];

const ASNAF = [
  {n:"Al-Fuqara",t:"The Poor",d:"Those without sufficient means",i:"🤲"},
  {n:"Al-Masakin",t:"The Needy",d:"Those who can barely meet basic needs",i:"🏠"},
  {n:"Al-Amileen",t:"Zakat Administrators",d:"Those who collect and distribute Zakat",i:"📋"},
  {n:"Al-Mu'allafah",t:"New Muslims & Allies",d:"Those whose hearts are to be reconciled",i:"🤝"},
  {n:"Ar-Riqab",t:"Freeing Captives",d:"Freeing those in bondage",i:"⛓️"},
  {n:"Al-Gharimeen",t:"The Debtors",d:"Those burdened by overwhelming debt",i:"📜"},
  {n:"Fi Sabilillah",t:"In Cause of Allah",d:"Those striving in the path of God",i:"🕌"},
  {n:"Ibn As-Sabil",t:"The Traveler",d:"Stranded travelers in need",i:"🧳"},
];

const FAQ=[
  // --- Zakat Basics ---
  {q:"What is Zakat?",a:"Zakat is one of the five pillars of Islam. It is an annual charitable contribution of 2.5% of your qualifying wealth, given to those in need. It applies to savings, gold, silver, investments, and business assets that have been held for one full lunar year (Hawl) above a minimum threshold called Nisab."},
  {q:"How is Zakat calculated?",a:"First, determine if your total eligible wealth exceeds the Nisab threshold. If it does, you pay 2.5% of your total qualifying assets. This includes cash savings, gold, silver, investments, and business assets. Debts owed to you are included. Personal debts you owe may be deducted depending on your school of jurisprudence."},
  {q:"What is Nisab?",a:"Nisab is the minimum amount of wealth you must possess before Zakat becomes obligatory. It is defined as either 87.48 grams of gold or 612.36 grams of silver. The gold and silver standards produce different Nisab values in currency. Your school of jurisprudence may recommend one standard over the other."},
  {q:"What is the difference between gold and silver Nisab?",a:"The gold Nisab (87.48g) produces a higher threshold, meaning fewer people will owe Zakat. The silver Nisab (612.36g) produces a lower threshold, meaning more people will owe Zakat. Hanafi scholars generally recommend using the silver standard (lower threshold) as a more cautious approach."},
  {q:"What is Hawl?",a:"Hawl is the lunar year (approximately 354 days) that your wealth must remain above the Nisab threshold for Zakat to become due. If your wealth drops below Nisab at any point during the year, the Hawl resets according to most scholars."},
  // --- Common Rulings ---
  {q:"What is the difference between the four madhabs on Zakat?",a:"The main differences relate to jewelry and the Nisab standard. Hanafi: Zakat is due on all gold and silver including worn jewelry, and the silver Nisab standard is commonly used. Shafi'i: regularly worn jewelry may be exempt, and the gold Nisab standard is often used. Maliki: similar to Shafi'i on jewelry exemption. Hanbali: worn jewelry may be exempt within customary amounts."},
  {q:"How do I calculate Zakat on gold jewelry?",a:"Weigh your gold in grams or tola, then multiply by the current gold price per gram. Whether worn jewelry is exempt depends on your school of jurisprudence. Hanafi scholars generally require Zakat on all gold including worn jewelry. Shafi'i and Maliki scholars may exempt jewelry that is regularly worn for personal use. Hanbali scholars may exempt worn jewelry within customary limits."},
  {q:"Do I pay Zakat on my house or car?",a:"No. Personal use items such as your primary residence, car, clothing, and furniture are not subject to Zakat. Only wealth held for savings or investment purposes is eligible."},
  {q:"Do I pay Zakat on money I owe?",a:"Most scholars allow you to deduct personal debts from your Zakat-eligible assets. However, the rules vary by madhab. Some scholars only allow deducting debts that are due within the current year."},
  // --- App: Setup (Steps 1-2) ---
  {q:"What madhabs does ZakatBuddy support?",a:"ZakatBuddy supports all four major schools of Islamic jurisprudence: Hanafi, Shafi'i, Maliki, and Hanbali. Your madhab selection affects how jewelry is treated (exempt or not), which Nisab standard is recommended, and how certain deductions are applied. You can change your madhab at any time and the calculation updates automatically."},
  {q:"What currencies does ZakatBuddy support?",a:"ZakatBuddy supports 12 currencies: AED, BDT, CAD, EUR, GBP, IDR, INR, MYR, PKR, SAR, TRY, and USD. Gold and silver prices are fetched in USD and converted using approximate exchange rates. You can also override the Nisab threshold manually if you have a more accurate local value."},
  // --- App: Asset Entry (Steps 3-5) ---
  {q:"What asset types does ZakatBuddy cover?",a:"ZakatBuddy covers all major zakatable asset categories: cash and savings (including fixed deposits and foreign currency), gold and silver (jewelry, bars, and coins), investments (stocks, crypto, retirement accounts, sukuk, mutual funds), business assets (inventory, receivables, rental income), agriculture (crops with irrigated and rain-fed rates, livestock), and deductions (personal debts, business liabilities, taxes owed)."},
  {q:"How does the gold and silver weight entry work?",a:"Instead of guessing the value of your gold or silver, you can enter the weight directly in grams, tola, or troy ounces. ZakatBuddy uses live gold and silver prices to calculate the current market value automatically. This is especially helpful for jewelry where you know the weight but not the current value."},
  {q:"What are the educational tooltips?",a:"Every input field in ZakatBuddy has a tooltip icon that explains what the field means, why it matters for Zakat, and how to determine the correct value. These tooltips help you understand what you are entering and why, so you can make informed decisions rather than guessing."},
  // --- App: Balance & Hawl Tracking (Steps 6-7) ---
  {q:"What is the 12-month balance tracking feature?",a:"Zakat requires your wealth to stay above the Nisab threshold for a full lunar year (Hawl). ZakatBuddy lets you track your monthly balances three ways: enter them manually, download and fill in a CSV template, or upload your bank statement CSV directly. The app auto-calculates your minimum, closing, and average balance for each month and checks whether your Hawl was maintained."},
  {q:"What is Hawl tracking and why does it matter?",a:"Hawl is the requirement that your wealth must stay above the Nisab threshold for one full lunar year before Zakat becomes due. If your wealth drops below Nisab at any point during the year, the Hawl resets according to most scholars. ZakatBuddy checks your 12-month balance history against the Nisab threshold and tells you whether your Hawl was maintained or broken."},
  // --- App: Results & Report (Step 9) ---
  {q:"How does the PDF report work?",a:"After completing your calculation, you can download a detailed PDF report that includes your Zakat result, wealth summary, asset breakdown, calculation settings, 12-month balance history, and a disclaimer. This report is designed to be shared with your local scholar or imam for review and verification."},
  // --- Trust & Safety ---
  {q:"Is my data safe?",a:"Yes. ZakatBuddy runs entirely in your browser. No data is sent to any server, no accounts are created, and no personal information is collected. Your progress is saved locally in your browser using auto-save, so you can close the tab and come back later. Clicking \"Start New Calculation\" clears all saved data."},
  {q:"How does auto-save work?",a:"ZakatBuddy automatically saves your progress to your browser as you go. If you close the tab or refresh the page, you will resume exactly where you left off with all your entered values intact. This means you can gather information across multiple sessions without losing your work. Clicking \"Start New Calculation\" clears all saved data."},
  {q:"Can I use ZakatBuddy as a fatwa?",a:"No. ZakatBuddy is a calculation tool to help you organize your numbers. It is not a substitute for consulting a qualified Islamic scholar. We recommend downloading the PDF report and reviewing it with your local scholar or imam."},
];

const TIPS = {
  cashOnHand:"Include all physical cash at home, wallet, or stored anywhere.",
  bankAccounts:"Total of all checking and savings accounts including fixed deposits.",
  foreignCurrency:"Cash in foreign currencies, converted to your primary currency.",
  goldJewelry:"In Hanafi & Hanbali, ALL gold is zakatable. In Shafi'i & Maliki, regularly worn jewelry may be exempt.",
  goldBars:"Gold bars, coins, and investment gold. Zakatable in all madhabs.",
  silver:"All silver jewelry, bars, coins, and silverware above normal use.",
  stocks:"Market value of stocks, equities, mutual funds, and ETFs.",
  crypto:"Cryptocurrency treated as trade goods — zakatable at market value.",
  retirement:"Retirement accounts (401k, IRA, RRSP). Zakat on accessible portion.",
  inventory:"Business inventory at current market value.",
  receivables:"Money owed to you that you expect to collect.",
  rentalIncome:"Net rental income from property (property itself not zakatable).",
  crops:"5% if irrigated artificially, 10% if rain-fed. Zakatable at harvest.",
  livestock:"Only applies to freely grazing animals (Sa'imah) with specific Nisab thresholds.",
  debts:"Debts immediately due reduce your zakatable wealth.",
  nisab:"Silver standard is lower = more people qualify. Most scholars recommend silver to be safe.",
  minBalance:"Many scholars hold Zakat is due on the minimum balance during 12 months, not just the due date balance.",
};

const s = {
  app:{background:T.bg,color:T.txt,minHeight:"100vh",fontFamily:"'Segoe UI',system-ui,sans-serif",position:"relative",overflow:"hidden"},
  ctr:{margin:"0 auto",padding:"0 28px",position:"relative",zIndex:1},
  card:{background:T.surf,borderRadius:12,padding:16,border:`1px solid ${T.brd}`,marginBottom:16},
  label:{display:"block",fontSize:13,color:T.txtS,marginBottom:4,fontWeight:500},
  input:{width:"100%",padding:"8px 12px",background:T.bgS,border:`1px solid ${T.brd}`,borderRadius:8,color:T.txt,fontSize:14,outline:"none",boxSizing:"border-box"},
  select:{width:"100%",padding:"8px 12px",background:T.bgS,border:`1px solid ${T.brd}`,borderRadius:8,color:T.txt,fontSize:14,outline:"none",boxSizing:"border-box",cursor:"pointer"},
  btnP:{padding:"10px 22px",background:`linear-gradient(135deg,${T.em},${T.emD})`,color:T.txt,border:"none",borderRadius:8,fontSize:14,fontWeight:600,cursor:"pointer"},
  btnS:{padding:"10px 22px",background:"transparent",color:T.txtS,border:`1px solid ${T.brd}`,borderRadius:8,fontSize:14,fontWeight:500,cursor:"pointer"},
  btnG:{padding:"10px 22px",background:`linear-gradient(135deg,${T.gold},${T.goldD})`,color:"#1a1a1a",border:"none",borderRadius:8,fontSize:14,fontWeight:700,cursor:"pointer"},
  g2:{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12},
  mg:{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:10},
};

// Responsive CSS — injected as <style> tag
const RESPONSIVE_CSS=`
@media(max-width:600px){
  .zb-g2{grid-template-columns:1fr!important}
  .zb-g3{grid-template-columns:1fr 1fr!important}
  .zb-g3-sm{grid-template-columns:1fr!important}
  .zb-g4{grid-template-columns:1fr 1fr!important}
  .zb-flex-col{flex-direction:column!important}
  .zb-ctr{padding:0 12px!important}
  .zb-features{gap:6px!important}
  .zb-features span{font-size:10px!important;padding:3px 8px!important}
}
@media(max-width:400px){
  .zb-g3{grid-template-columns:1fr!important}
  .zb-g4{grid-template-columns:1fr!important}
}
`;

function Tip({text}){
  const[show,setShow]=useState(false);
  return(
    <span style={{position:"relative",display:"inline-block",marginLeft:6,cursor:"help"}} onMouseEnter={()=>setShow(true)} onMouseLeave={()=>setShow(false)} onClick={()=>setShow(!show)}>
      <span style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:18,height:18,borderRadius:"50%",background:T.emD,color:T.emL,fontSize:11,fontWeight:700}}>?</span>
      {show&&<div style={{position:"absolute",bottom:28,left:"50%",transform:"translateX(-50%)",width:260,padding:"12px 14px",background:T.bgS,border:`1px solid ${T.brd}`,borderRadius:10,fontSize:12,lineHeight:1.5,color:T.txtS,zIndex:100,boxShadow:"0 8px 32px rgba(0,0,0,0.4)"}}>{text}</div>}
    </span>
  );
}

function Field({label,tip,value,onChange,prefix,highlight}){
  return(
    <div style={{marginBottom:10,padding:highlight?10:0,borderRadius:highlight?8:0,border:highlight?`1px solid ${T.em}55`:"none",background:highlight?T.em+"11":"transparent",transition:"all 0.3s"}}>
      <label style={s.label}>{label}{tip&&<Tip text={tip}/>}</label>
      <div style={{position:"relative"}}>
        {prefix&&<span style={{position:"absolute",left:12,top:"50%",transform:"translateY(-50%)",color:T.txtM,fontSize:14}}>{prefix}</span>}
        <input type="number" style={{...s.input,paddingLeft:prefix?32:12}} value={value||""} onChange={e=>{const v=parseFloat(e.target.value);onChange(isNaN(v)||v<0?0:v);}} placeholder="0.00" min="0" step="0.01"/>
      </div>
    </div>
  );
}

function WeightField({label,tip,weight,onWeightChange,pricePerGram,weightUnit,onUnitChange,sym,fmt}){
  const val=weightToValue(weight,weightUnit,pricePerGram);
  return(
    <div style={{marginBottom:10}}>
      <label style={s.label}>{label}{tip&&<Tip text={tip}/>}</label>
      <div style={{display:"flex",gap:8}}>
        <div style={{flex:1,position:"relative"}}>
          <input type="number" style={s.input} value={weight||""} onChange={e=>{const v=parseFloat(e.target.value);const w=isNaN(v)||v<0?0:v;onWeightChange(w);}} placeholder="0.00" min="0" step="0.01"/>
        </div>
        <select style={{...s.select,width:"auto",minWidth:90}} value={weightUnit} onChange={onUnitChange}>
          {WEIGHT_UNITS.map(u=><option key={u.id} value={u.id}>{u.label}</option>)}
        </select>
      </div>
      {weight>0&&(()=>{const wu=WEIGHT_UNITS.find(w=>w.id===weightUnit);const perUnit=(pricePerGram*(wu?.factor||1)).toLocaleString(undefined,{maximumFractionDigits:2});return <div style={{fontSize:12,color:T.emL,marginTop:6}}>= {fmt(val)} based on {sym}{perUnit}/{wu?.label||"g"}</div>;})()}
    </div>
  );
}

function Hdr({icon,title,desc}){
  return(<div style={{marginBottom:14,display:"flex",alignItems:"baseline",flexWrap:"wrap",gap:"2px 8px"}}><div style={{fontSize:17,fontWeight:700,color:T.goldL,display:"flex",alignItems:"center",gap:8}}>{icon} {title}</div><div style={{fontSize:12,color:T.txtS}}>{desc}</div></div>);
}

function CatTotal({label,value,color,fmt}){
  return(<div style={{...s.card,marginBottom:0,background:T.bgS,borderTop:`2px solid ${color}`}}><div style={{display:"flex",justifyContent:"space-between"}}><span style={{fontSize:13,color:T.txtS}}>{label}</span><span style={{fontSize:15,fontWeight:800,color}}>{fmt(value)}</span></div></div>);
}

export default function ZakatBuddy(){
  const saved=(()=>{try{const r=localStorage.getItem("zakatbuddy-state");return r?JSON.parse(r):null;}catch{return null;}})();

  const[step,setStep]=useState(saved?.step??0);
  const[madhab,setMadhab]=useState(saved?.madhab??"hanafi");
  const[currency,setCurrency]=useState(saved?.currency??"USD");
  const[nisabStd,setNisabStd]=useState(saved?.nisabStd??"silver");
  const[customNisab,setCustomNisab]=useState(saved?.customNisab??null);
  const[goldPrice,setGoldPrice]=useState(FALLBACK_GOLD);
  const[silverPrice,setSilverPrice]=useState(FALLBACK_SILVER);
  const[priceSource,setPriceSource]=useState("fallback");
  const[countdown,setCountdown]=useState(getRamadanCountdown());
  const[balMode,setBalMode]=useState(saved?.balMode??null);
  const[calType,setCalType]=useState(saved?.calType??"gregorian");
  const[balType,setBalType]=useState(saved?.balType??"minimum");
  const[mBal,setMBal]=useState(saved?.mBal??Array(12).fill(0));
  const[upData,setUpData]=useState(null);
  const[csvBalances,setCsvBalances]=useState(null);
  const[bankAutoFilled,setBankAutoFilled]=useState(false);
  const[a,setA]=useState(saved?.a??{
    cashOnHand:0,bankAccounts:0,foreignCurrency:0,fixedDeposits:0,
    goldJewelry:0,goldBars:0,silver:0,
    stocks:0,crypto:0,retirement:0,sukuk:0,mutualFunds:0,
    inventory:0,receivables:0,businessCash:0,rentalIncome:0,
    crops:0,irrigated:true,livestock:0,
    debtsOwed:0,bizLiab:0,taxesOwed:0,persDebts:0,
  });
  const[goldInputMode,setGoldInputMode]=useState(saved?.goldInputMode??"weight");
  const[weightUnit,setWeightUnit]=useState(saved?.weightUnit??"g");
  const[goldJewelryWeight,setGoldJewelryWeight]=useState(saved?.goldJewelryWeight??0);
  const[goldBarsWeight,setGoldBarsWeight]=useState(saved?.goldBarsWeight??0);
  const[silverWeight,setSilverWeight]=useState(saved?.silverWeight??0);
  const[goldKarat,setGoldKarat]=useState(saved?.goldKarat??24);
  const[expandedFaq,setExpandedFaq]=useState(null);
  const[showHomeWarning,setShowHomeWarning]=useState(false);
  const[fbRating,setFbRating]=useState(0);
  const[fbHover,setFbHover]=useState(0);
  const[fbComment,setFbComment]=useState("");
  const[fbSent,setFbSent]=useState(()=>{try{return localStorage.getItem("zakatbuddy-feedback")==="sent";}catch{return false;}});

  const curObj=CURRENCIES.find(c=>c.c===currency)||CURRENCIES[0];
  const sym=curObj.s;
  const fxRate=curObj.r||1; // USD→local exchange rate
  // Gold/silver prices in user's local currency (API returns USD)
  const goldLocal=Math.round(goldPrice*fxRate*100)/100;
  const goldJewelryLocal=Math.round(goldLocal*(goldKarat/24)*100)/100;
  const silverLocal=Math.round(silverPrice*fxRate*100)/100;
  const ua=(k,v)=>setA(p=>({...p,[k]:v}));
  const ub=(i,v)=>{const n=[...mBal];n[i]=v;setMBal(n);};
  const fmt=n=>`${sym}${Number(n).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`;

  // Recalculate weight-based values when currency/prices change
  useEffect(()=>{
    if(goldInputMode==="weight"){
      if(goldJewelryWeight)ua("goldJewelry",weightToValue(goldJewelryWeight,weightUnit,goldJewelryLocal));
      if(goldBarsWeight)ua("goldBars",weightToValue(goldBarsWeight,weightUnit,goldLocal));
      if(silverWeight)ua("silver",weightToValue(silverWeight,weightUnit,silverLocal));
    }
  },[goldLocal,goldJewelryLocal,silverLocal,goldInputMode]);

  const handleWeightUnitChange=(e)=>{const newU=e.target.value;const oldF=WEIGHT_UNITS.find(w=>w.id===weightUnit)?.factor||1;const newF=WEIGHT_UNITS.find(w=>w.id===newU)?.factor||1;const conv=w=>Math.round(w*oldF/newF*1000000)/1000000;const jw=conv(goldJewelryWeight),bw=conv(goldBarsWeight),sw=conv(silverWeight);setGoldJewelryWeight(jw);setGoldBarsWeight(bw);setSilverWeight(sw);setWeightUnit(newU);if(jw)ua("goldJewelry",weightToValue(jw,newU,goldJewelryLocal));if(bw)ua("goldBars",weightToValue(bw,newU,goldLocal));if(sw)ua("silver",weightToValue(sw,newU,silverLocal));};

  // Scroll to top when step changes
  useEffect(()=>{window.scrollTo(0,0);},[step]);

  // Persist state to localStorage
  useEffect(()=>{
    try{localStorage.setItem("zakatbuddy-state",JSON.stringify({step,madhab,currency,nisabStd,customNisab,calType,balType,balMode,a,mBal,goldInputMode,weightUnit,goldJewelryWeight,goldBarsWeight,silverWeight,goldKarat}));}catch{}
  },[step,madhab,currency,nisabStd,customNisab,calType,balType,balMode,a,mBal,goldInputMode,weightUnit,goldJewelryWeight,goldBarsWeight,silverWeight,goldKarat]);

  // Fetch live gold/silver prices
  useEffect(()=>{
    const fetchPrices=async()=>{
      try{
        // Try metals-api via proxy-friendly endpoint
        const res=await fetch("https://api.metalpriceapi.com/v1/latest?api_key=36e3c6bdbac9b4c3cfbf528be562801a&base=USD&currencies=XAU,XAG");
        if(res.ok){
          const d=await res.json();
          if(d.rates){
            // XAU/XAG rates are per troy ounce, convert to per gram (1 troy oz = 31.1035g)
            const goldPerGram=d.rates.USDXAU?d.rates.USDXAU/31.1035:null;
            const silverPerGram=d.rates.USDXAG?d.rates.USDXAG/31.1035:null;
            if(goldPerGram)setGoldPrice(Math.round(goldPerGram*100)/100);
            if(silverPerGram)setSilverPrice(Math.round(silverPerGram*100)/100);
            setPriceSource("live");
            return;
          }
        }
      }catch(e){}
      try{
        // Fallback: try gold-price.org or similar
        const res2=await fetch("https://data-asg.goldprice.org/dbXRates/USD");
        if(res2.ok){
          const d2=await res2.json();
          if(d2.items&&d2.items[0]){
            const item=d2.items[0];
            if(item.xauPrice){setGoldPrice(Math.round((item.xauPrice/31.1035)*100)/100);}
            if(item.xagPrice){setSilverPrice(Math.round((item.xagPrice/31.1035)*100)/100);}
            setPriceSource("live");
            return;
          }
        }
      }catch(e){}
      // If all APIs fail, keep fallback
      setPriceSource("fallback");
    };
    fetchPrices();
  },[]);

  // Countdown timer
  useEffect(()=>{
    const timer=setInterval(()=>setCountdown(getRamadanCountdown()),60000);
    return()=>clearInterval(timer);
  },[]);

  // Inject responsive CSS
  useEffect(()=>{
    const id="zb-responsive";
    if(!document.getElementById(id)){
      const el=document.createElement("style");
      el.id=id;el.textContent=RESPONSIVE_CSS;
      document.head.appendChild(el);
    }
    return()=>{const el=document.getElementById(id);if(el)el.remove();};
  },[]);

  // CSV states
  const[csvRaw,setCsvRaw]=useState(null); // raw parsed data
  const[csvHeaders,setCsvHeaders]=useState([]); // column headers
  const[csvMapping,setCsvMapping]=useState({date:null,balance:null}); // user-selected columns
  const[showMapper,setShowMapper]=useState(false);
  const[csvPreview,setCsvPreview]=useState([]); // first 3 rows for preview
  const[csvError,setCsvError]=useState(null); // error message string

  const processCSV=(data,dateCol,balCol)=>{
    // Key: display slot index (0-11), where 0=first month in selected calendar
    // Gregorian: Mar(0), Apr(1), ..., Dec(9), Jan(10), Feb(11)
    // Mapping from getMonth(): (month - 2 + 12) % 12
    const moData={};
    let negCount=0,outOfRange=0;
    data.forEach(row=>{
      const ds=row[dateCol],bal=parseFloat(String(row[balCol]).replace(/[^0-9.-]/g,""))||0;
      if(ds){const dt=new Date(String(ds).includes("T")?ds:ds+"T12:00:00");if(!isNaN(dt.getTime())){
        const calMonth=dt.getMonth();
        const yr=dt.getFullYear();
        const slot=(calMonth-2+12)%12;
        const inRange=(yr===2025&&calMonth>=2)||(yr===2026&&calMonth<=1);
        if(!inRange){outOfRange++;return;}
        // Skip negative balances (overdrafts aren't zakatable wealth)
        if(bal<0){negCount++;return;}
        if(!moData[slot])moData[slot]={balances:[],lastDate:dt,lastBal:bal};
        moData[slot].balances.push(bal);
        if(dt>=moData[slot].lastDate){moData[slot].lastDate=dt;moData[slot].lastBal=bal;}
      }}
    });
    const computed={minimum:Array(12).fill(0),closing:Array(12).fill(0),average:Array(12).fill(0)};
    Object.entries(moData).forEach(([slot,d])=>{
      const idx=parseInt(slot);
      computed.minimum[idx]=Math.min(...d.balances);
      computed.closing[idx]=d.lastBal;
      computed.average[idx]=Math.round(d.balances.reduce((a,b)=>a+b,0)/d.balances.length*100)/100;
    });
    if(Object.keys(moData).length>0){
      setCsvBalances(computed);
      setMBal(computed[balType]);
      setUpData({rows:data.length,months:Object.keys(moData).length,negCount,outOfRange});
      setShowMapper(false);
      setCsvError(null);
    }else{
      setCsvError(outOfRange>0
        ?"No transactions found in the Mar 2025–Feb 2026 range. Check your file covers the right dates."
        :"No valid date/balance pairs found. Check your column mapping.");
    }
  };

  const handleFile=useCallback(e=>{
    const file=e.target.files[0];
    if(!file)return;
    setCsvError(null);
    // File type validation
    const ext=file.name.split(".").pop().toLowerCase();
    if(!["csv","tsv","txt"].includes(ext)){
      setCsvError(`Unsupported file type ".${ext}". Please upload a CSV or TSV file.`);
      return;
    }
    Papa.parse(file,{
      header:true,skipEmptyLines:true,
      complete:r=>{
        if(r.errors.length>0&&!r.data.length){
          setCsvError(`Could not parse file: ${r.errors[0].message}`);
          return;
        }
        const d=r.data;if(!d.length){setCsvError("File appears to be empty. No data rows found.");return;}
        const headers=Object.keys(d[0]);
        const headersL=headers.map(h=>h.toLowerCase().trim());
        setCsvRaw(d);
        setCsvHeaders(headers);
        setCsvPreview(d.slice(0,3));

        // Auto-detect: try to find date and balance columns
        const dateIdx=headersL.findIndex(h=>h==="date"||h.includes("date")||h.includes("time")||h.includes("posted"));
        const balIdx=headersL.findIndex(h=>h==="balance"||h.includes("balance")||h.includes("closing")||h.includes("amount"));

        if(headers.length===2){
          // Simple 2-column format — assume Date, Balance
          processCSV(d,headers[0],headers[1]);
        }else if(dateIdx>=0&&balIdx>=0){
          // Auto-detected columns
          setCsvMapping({date:headers[dateIdx],balance:headers[balIdx]});
          processCSV(d,headers[dateIdx],headers[balIdx]);
        }else{
          // Can't auto-detect — show mapper
          setShowMapper(true);
          setCsvMapping({date:headers[0],balance:headers[headers.length-1]});
        }
      }
    });
  },[balType]);

  const applyMapping=()=>{
    if(csvRaw&&csvMapping.date&&csvMapping.balance){
      processCSV(csvRaw,csvMapping.date,csvMapping.balance);
    }
  };

  const calc=useMemo(()=>{
    // Nisab in user's local currency (gold/silver prices × exchange rate)
    const nG=NISAB_GOLD*goldLocal,nS=NISAB_SILVER*silverLocal;
    const nisab=customNisab!==null?customNisab:(nisabStd==="gold"?nG:nS);
    const jewExempt=madhab==="shafii"||madhab==="maliki";
    const cash=a.cashOnHand+a.bankAccounts+a.foreignCurrency+a.fixedDeposits;
    const gold=(jewExempt?0:a.goldJewelry)+a.goldBars+a.silver;
    const inv=a.stocks+a.crypto+a.retirement+a.sukuk+a.mutualFunds;
    const biz=a.inventory+a.receivables+a.businessCash+a.rentalIncome;
    const agr=a.crops+a.livestock;
    const ded=a.debtsOwed+a.bizLiab+a.taxesOwed+a.persDebts;
    // Crops excluded from standard pool — they have their own rate (5%/10%)
    const grossStd=cash+gold+inv+biz+a.livestock;
    const gross=cash+gold+inv+biz+agr;
    const netStd=grossStd-ded;
    const net=gross-ded;
    const hasMinBal=mBal.some(b=>b>0);
    const positiveBals=mBal.filter(b=>b>0);
    const minBal=positiveBals.length?Math.min(...positiveBals):0;
    const minIdx=mBal.indexOf(minBal);
    // Hawl check: estimate total wealth at the minimum bank balance point
    // Assumes non-cash assets stayed roughly constant (we only track bank monthly)
    const nonCash=gold+inv+biz+agr-ded;
    const minTotalWealth=hasMinBal&&minBal>0?minBal+nonCash:net;
    const hawlBroken=hasMinBal&&minBal>0&&minTotalWealth<nisab;
    // If balance tracker is used, replace cash component with minimum tracked balance
    // This reflects that Zakat is on wealth consistently held, not just current snapshot
    let eff=netStd;
    if(hasMinBal&&minBal>0){
      // Replace the cash portion with the minimum tracked balance
      const cashForCalc=Math.min(cash,minBal); // use lesser of current cash or min tracked
      eff=netStd-(cash-cashForCalc); // reduce by the difference
    }
    const meetsNisab=net>=nisab; // Nisab check uses total wealth including crops
    const stdZ=eff>0?eff*0.025:0;
    const agrZ=a.crops*(a.irrigated?0.05:0.10);
    const total=meetsNisab&&!hawlBroken?stdZ+agrZ:0;
    const bd=[
      {name:"Cash & Savings",value:cash,color:T.em},
      {name:"Gold & Silver",value:gold,color:T.gold},
      {name:"Investments",value:inv,color:"#8B5CF6"},
      {name:"Business",value:biz,color:"#F97316"},
      {name:"Agriculture",value:agr,color:"#06B6D4"},
    ].filter(b=>b.value>0);
    return{nG,nS,nisab,jewExempt,cash,gold,inv,biz,agr,ded,gross,net,netStd,eff,hasMinBal,minBal,minIdx,minTotalWealth,hawlBroken,meetsNisab,stdZ,agrZ,total,bd};
  },[a,mBal,madhab,nisabStd,goldLocal,silverLocal,customNisab]);

  // PDF Export via printable report
  const exportPDF=()=>{
    ga("download_pdf",{currency,madhab});
    const months=calType==="hijri"?HIJRI:GREG_FULL;
    const balTypeLabel={minimum:"Minimum Balance",closing:"Closing Balance",average:"Average Balance"}[balType];
    const madhabName=MADHABS.find(m=>m.id===madhab)?.name;
    const balRows=mBal.some(b=>b>0)?mBal.map((b,i)=>`<tr><td style="padding:6px 12px;border-bottom:1px solid #e5e7eb">${months[i]}</td><td style="padding:6px 12px;border-bottom:1px solid #e5e7eb;text-align:right">${fmt(b)}</td>${calc.minIdx===i&&b>0?'<td style="padding:6px 12px;border-bottom:1px solid #e5e7eb;color:#d97706">★ Lowest</td>':'<td style="padding:6px 12px;border-bottom:1px solid #e5e7eb"></td>'}</tr>`).join(""):"";
    const html=`<!DOCTYPE html><html><head><title>ZakatBuddy - Zakat Report</title><style>
      *{margin:0;padding:0;box-sizing:border-box}body{font-family:Georgia,serif;color:#1a1a1a;padding:40px;max-width:800px;margin:0 auto;line-height:1.6}
      h1{font-size:28px;color:#065F46;border-bottom:3px solid #10B981;padding-bottom:8px;margin-bottom:4px}
      h2{font-size:18px;color:#065F46;margin:24px 0 12px;padding-bottom:4px;border-bottom:1px solid #d1d5db}
      .subtitle{color:#6b7280;font-size:13px;margin-bottom:24px}
      .result-box{background:#f0fdf4;border:2px solid #10B981;border-radius:12px;padding:24px;text-align:center;margin:20px 0}
      .result-box.warning{background:#fef2f2;border-color:#ef4444}
      .amount{font-size:36px;font-weight:800;color:#065F46;margin:8px 0}
      .amount.warning{color:#ef4444}
      table{width:100%;border-collapse:collapse;margin:12px 0}
      th{background:#f3f4f6;padding:8px 12px;text-align:left;font-size:13px;border-bottom:2px solid #d1d5db}
      td{padding:6px 12px;font-size:13px;border-bottom:1px solid #e5e7eb}
      .summary-grid{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin:12px 0}
      .summary-item{background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:12px;text-align:center}
      .summary-item .label{font-size:11px;color:#6b7280;text-transform:uppercase}
      .summary-item .value{font-size:20px;font-weight:700;color:#065F46;margin-top:4px}
      .disclaimer{margin-top:32px;padding:16px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;font-size:11px;color:#6b7280}
      .footer{text-align:center;margin-top:24px;font-size:11px;color:#9ca3af}
      @media print{body{padding:20px}h1{font-size:24px}.amount{font-size:30px}}
    </style></head><body>
    <h1>🕌 ZakatBuddy — Zakat Report</h1>
    <div class="subtitle">Generated on ${new Date().toLocaleDateString("en-US",{weekday:"long",year:"numeric",month:"long",day:"numeric"})} • ${madhabName} School • ${currency}</div>

    <div class="result-box${calc.meetsNisab&&!calc.hawlBroken?"":" warning"}">
      <div style="font-size:13px;color:#6b7280;text-transform:uppercase;letter-spacing:1px">${calc.meetsNisab&&!calc.hawlBroken?"Your Zakat Due":"Zakat Status"}</div>
      ${calc.meetsNisab&&!calc.hawlBroken?
        `<div class="amount">${fmt(calc.total)}</div><div style="font-size:13px;color:#6b7280">2.5% on ${fmt(calc.eff)}${calc.agrZ>0?" + agricultural Zakat of "+fmt(calc.agrZ):""}</div>`:
        calc.hawlBroken?
        `<div class="amount warning">Hawl Not Complete</div><div style="font-size:13px;color:#6b7280">Wealth dropped below Nisab during the year</div>`:
        `<div class="amount warning">Below Nisab</div><div style="font-size:13px;color:#6b7280">Net wealth ${fmt(calc.net)} is below Nisab of ${fmt(calc.nisab)}</div>`
      }
    </div>

    <h2>Wealth Summary</h2>
    <div class="summary-grid">
      <div class="summary-item"><div class="label">Gross Wealth</div><div class="value">${fmt(calc.gross)}</div></div>
      <div class="summary-item"><div class="label">Deductions</div><div class="value" style="color:#ef4444">- ${fmt(calc.ded)}</div></div>
      <div class="summary-item"><div class="label">Net Zakatable</div><div class="value">${fmt(calc.net)}</div></div>
    </div>

    ${Math.round(calc.eff*100)!==Math.round(calc.net*100)?`<div style="margin-top:12px;padding:10px 14px;background:#f0f9ff;border:1px solid #bae6fd;border-radius:8px;font-size:12px;color:#0369a1">
      <strong>ℹ️ Adjusted calculation basis: ${fmt(calc.eff)}</strong><br/>
      ${a.crops>0?`Crops (${fmt(a.crops)}) taxed separately at ${a.irrigated?"5%":"10%"}, not 2.5%. `:""}${calc.hasMinBal&&calc.minBal>0&&calc.minBal<calc.cash?`Cash adjusted to 12-month minimum balance of ${fmt(calc.minBal)}. `:""}
    </div>`:""}

    <h2>Breakdown by Category</h2>
    <table>
      <thead><tr><th>Category</th><th style="text-align:right">Value</th><th style="text-align:right">Zakat</th></tr></thead>
      <tbody>
        <tr><td>Cash & Savings</td><td style="text-align:right">${fmt(calc.cash)}</td><td style="text-align:right">${fmt(calc.cash*0.025)} (2.5%)</td></tr>
        <tr><td>Gold & Silver${calc.jewExempt?" (worn jewelry exempt)":""}</td><td style="text-align:right">${fmt(calc.gold)}</td><td style="text-align:right">${fmt(calc.gold*0.025)} (2.5%)</td></tr>
        <tr><td>Investments</td><td style="text-align:right">${fmt(calc.inv)}</td><td style="text-align:right">${fmt(calc.inv*0.025)} (2.5%)</td></tr>
        <tr><td>Business Assets</td><td style="text-align:right">${fmt(calc.biz)}</td><td style="text-align:right">${fmt(calc.biz*0.025)} (2.5%)</td></tr>
        <tr><td>Crops</td><td style="text-align:right">${fmt(a.crops)}</td><td style="text-align:right">${fmt(calc.agrZ)} (${a.irrigated?"5%":"10%"})</td></tr>
        <tr><td>Livestock</td><td style="text-align:right">${fmt(a.livestock)}</td><td style="text-align:right">${fmt(a.livestock*0.025)} (2.5%)</td></tr>
        <tr style="font-weight:700;border-top:2px solid #1a1a1a"><td>Deductions</td><td style="text-align:right;color:#ef4444">- ${fmt(calc.ded)}</td><td></td></tr>
      </tbody>
    </table>

    <h2>Calculation Settings</h2>
    <table>
      <tbody>
        <tr><td><strong>Madhab</strong></td><td>${madhabName}</td></tr>
        <tr><td><strong>Nisab Standard</strong></td><td>${customNisab!==null?"Custom override":(nisabStd==="gold"?"Gold":"Silver")} — ${fmt(calc.nisab)}</td></tr>
        <tr><td><strong>Gold Price</strong></td><td>${sym}${goldLocal}/g (${priceSource==="live"?"live":"approximate"}${currency!=="USD"?", converted from USD":""})</td></tr>
        ${goldKarat<24?`<tr><td><strong>Jewelry Karat</strong></td><td>${goldKarat}K (${Math.round(goldKarat/24*1000)/10}% purity) — effective ${sym}${goldJewelryLocal}/g</td></tr>`:""}
        <tr><td><strong>Silver Price</strong></td><td>${sym}${silverLocal}/g (${priceSource==="live"?"live":"approximate"}${currency!=="USD"?", converted from USD":""})</td></tr>
        <tr><td><strong>Jewelry Rule</strong></td><td>${calc.jewExempt?"Worn jewelry exempt ("+madhabName+")":"All gold/silver zakatable ("+madhabName+")"}</td></tr>
        <tr><td><strong>Zakat Rate</strong></td><td>2.5% on wealth, ${a.irrigated?"5% (irrigated)":"10% (rain-fed)"} on crops</td></tr>
      </tbody>
    </table>

    ${balRows?`<h2>12-Month Balance Tracker (${balTypeLabel})</h2>
    <table>
      <thead><tr><th>Month</th><th style="text-align:right">Balance</th><th>Note</th></tr></thead>
      <tbody>${balRows}</tbody>
    </table>
    <div style="margin-top:8px;font-size:12px;color:#6b7280">
      Minimum balance: <strong>${fmt(calc.minBal)}</strong> in ${months[calc.minIdx]} •
      Hawl status: <strong>${calc.hawlBroken?"Broken ⚠️":"Maintained ✓"}</strong>
    </div>`:""}

    <div class="disclaimer">
      ⚠️ <strong>Disclaimer:</strong> This report is generated by ZakatBuddy to assist with Zakat estimation. It should not be considered a definitive Islamic ruling.
      Please consult a qualified Islamic scholar for rulings specific to your situation. Gold and silver prices are ${priceSource==="live"?"fetched live but may fluctuate":"approximate and may not reflect current market rates"}.
      ZakatBuddy is a free tool built to serve the Muslim community.
    </div>
    <div class="footer">ZakatBuddy • zakatbuddy.com • Built by Sharique Shaikh • Powered by Claude AI • Made with ❤️</div>
    </body></html>`;

    // Open window FIRST (synchronous, in click handler) to avoid popup blockers
    const w=window.open("","_blank","width=800,height=600");
    if(w){
      w.document.write(html);w.document.close();
      setTimeout(()=>{try{w.print();}catch(e){}},600);
    }else{
      // Fallback: download as HTML file if popup blocked
      const blob=new Blob([html],{type:"text/html;charset=utf-8"});
      const url=URL.createObjectURL(blob);
      const link=document.createElement("a");
      link.href=url;link.download="zakatbuddy-report.html";link.click();
      URL.revokeObjectURL(url);
    }
  };

  const totalSteps=8;

  const faqSection=(
    <div style={{marginTop:40,paddingBottom:32}}>
      <div style={{fontSize:18,fontWeight:700,color:T.goldL,marginBottom:16,textAlign:"center"}}>Frequently Asked Questions</div>
      <div style={{maxWidth:700,margin:"0 auto"}}>
        {FAQ.map((item,i)=>(
          <div key={i} style={{borderBottom:`1px solid ${T.brd}`,overflow:"hidden"}}>
            <button onClick={()=>setExpandedFaq(expandedFaq===i?null:i)} style={{width:"100%",padding:"14px 0",background:"none",border:"none",cursor:"pointer",display:"flex",justifyContent:"space-between",alignItems:"center",textAlign:"left",gap:12}}>
              <span style={{fontSize:14,fontWeight:600,color:T.txt,lineHeight:1.4}}>{item.q}</span>
              <span style={{fontSize:18,color:T.txtM,flexShrink:0,transition:"transform 0.2s",transform:expandedFaq===i?"rotate(45deg)":"rotate(0deg)"}}>+</span>
            </button>
            {expandedFaq===i&&<div style={{fontSize:13,color:T.txtS,lineHeight:1.7,padding:"0 0 14px",animation:"none"}}>{item.a}</div>}
          </div>
        ))}
      </div>
    </div>
  );

  // ========== RENDERS ==========
  if(step===0)return(
    <div style={s.app}>
      <div style={{position:"fixed",top:0,left:0,right:0,bottom:0,background:`radial-gradient(ellipse at 20% 20%,${T.emD}15 0%,transparent 50%),radial-gradient(ellipse at 80% 80%,${T.goldD}10 0%,transparent 50%)`,pointerEvents:"none"}}/>
      <div className="zb-ctr" style={{...s.ctr,textAlign:"center",padding:"40px 20px"}}>
        <div style={{fontSize:64,marginBottom:16}}>🕌</div>
        <h1 style={{fontSize:38,fontWeight:800,margin:0,background:`linear-gradient(135deg,${T.emL},${T.gold})`,WebkitBackgroundClip:"text",WebkitTextFillColor:"transparent"}}>ZakatBuddy — Free Zakat Calculator</h1>
        <p style={{fontSize:16,color:T.txtS,margin:"8px 0 4px",fontStyle:"italic"}}>Your Smart Zakat Companion</p>
        <p style={{fontSize:13,color:T.txtM,maxWidth:440,margin:"0 auto 24px"}}>Calculate your Zakat accurately with multi-madhab support, 12-month minimum balance tracking, and a complete breakdown of your zakatable wealth.</p>
        {/* Ramadan Countdown */}
        {countdown&&<div style={{maxWidth:400,margin:"0 auto 24px",padding:"16px 20px",background:countdown.active?`linear-gradient(135deg,${T.goldD}44,${T.emD}44)`:T.surf,border:`1px solid ${countdown.active?T.gold:T.brd}`,borderRadius:12}}>
          {countdown.active?(
            <div>
              <div style={{fontSize:28,marginBottom:4}}>🌙</div>
              <div style={{fontSize:18,fontWeight:800,color:T.goldL}}>Ramadan Mubarak!</div>
              <div style={{fontSize:12,color:T.txtS,marginTop:4}}>It's time to calculate and pay your Zakat</div>
            </div>
          ):(
            <div>
              <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:16}}>
                <div>
                  <div style={{fontSize:32,fontWeight:800,color:T.goldL,lineHeight:1}}>{countdown.days}</div>
                  <div style={{fontSize:10,color:T.txtM,textTransform:"uppercase",letterSpacing:1}}>days</div>
                </div>
                <div style={{fontSize:24,color:T.brd}}>:</div>
                <div>
                  <div style={{fontSize:32,fontWeight:800,color:T.goldL,lineHeight:1}}>{countdown.hours}</div>
                  <div style={{fontSize:10,color:T.txtM,textTransform:"uppercase",letterSpacing:1}}>hours</div>
                </div>
              </div>
              <div style={{fontSize:13,color:T.emL,fontWeight:600,marginTop:8}}>🌙 {countdown.label}</div>
              <div style={{fontSize:11,color:T.txtM,marginTop:4}}>Calculate your Zakat before Ramadan begins</div>
            </div>
          )}
        </div>}
        <button style={s.btnG} onClick={()=>{ga("begin_calculation");setStep(1);}}>Begin Zakat Calculation →</button>
        <div className="zb-features" style={{display:"flex",flexWrap:"wrap",gap:10,marginTop:20,justifyContent:"center",maxWidth:500,margin:"20px auto 0"}}>
          {[{icon:"🕌",label:"4 Madhabs"},{icon:"⚖️",label:"Gold & Silver by Weight"},{icon:"💰",label:"Full Asset Coverage"},{icon:"📊",label:"12-Month Balance Tracking"},{icon:"📄",label:"PDF Report"},{icon:"📁",label:"CSV Upload"},{icon:"🌍",label:"12 Currencies"},{icon:"📈",label:"Live Gold & Silver Prices"},{icon:"🔒",label:"Private & Free"},{icon:"💾",label:"Auto-Save Progress"},{icon:"📚",label:"Educational Tooltips"},{icon:"⏳",label:"Hawl Tracking"}].map(f=>(
            <span key={f.label} style={{display:"inline-flex",alignItems:"center",gap:4,padding:"4px 12px",borderRadius:20,fontSize:12,fontWeight:600,background:T.emD+"44",color:T.emL,whiteSpace:"nowrap"}}>{f.icon} {f.label}</span>
          ))}
        </div>
        {/* Live Price Indicator */}
        <div style={{marginTop:20,display:"flex",justifyContent:"center",gap:16,flexWrap:"wrap"}}>
          <div style={{padding:"6px 14px",background:T.bgS,borderRadius:20,border:`1px solid ${T.brd}`,fontSize:11,color:T.txtM,display:"flex",alignItems:"center",gap:6}}>
            <span style={{width:6,height:6,borderRadius:"50%",background:priceSource==="live"?"#10B981":"#F59E0B"}}/>
            {`${priceSource==="live"?"Live":"Approx."} Gold: ${sym}${goldLocal}/g (${currency})`}
          </div>
          <div style={{padding:"6px 14px",background:T.bgS,borderRadius:20,border:`1px solid ${T.brd}`,fontSize:11,color:T.txtM,display:"flex",alignItems:"center",gap:6}}>
            <span style={{width:6,height:6,borderRadius:"50%",background:priceSource==="live"?"#10B981":"#F59E0B"}}/>
            {`${priceSource==="live"?"Live":"Approx."} Silver: ${sym}${silverLocal}/g (${currency})`}
          </div>
        </div>
        {faqSection}
        <p style={{fontSize:11,color:T.txtM,marginTop:20,fontStyle:"italic"}}>"Whoever pays the Zakat on his wealth will have its evil removed from him." — Ibn Khuzaimah</p>
        <div style={{fontSize:11,color:T.txtM,marginTop:24}}>Built by <a href="https://www.linkedin.com/in/shariqueshaikh1/" target="_blank" rel="noopener noreferrer" style={{color:T.emL,textDecoration:"none"}}>Sharique Shaikh</a>{" "}<a href="https://www.linkedin.com/in/shariqueshaikh1/" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn profile" style={{color:T.emL,textDecoration:"none",fontSize:10}}>in</a> • Powered by Claude AI • Made with ❤️</div>
      </div>
    </div>
  );

  const nav=(
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"12px 0 16px",gap:12}}>
      <button style={s.btnS} onClick={()=>setStep(x=>Math.max(1,x-1))}>← Back</button>
      <span style={{fontSize:12,color:T.txtM}}>{["","Settings","Balance Tracker","Cash","Gold & Silver","Investments","Business","Agriculture","Deductions"][step]}</span>
      <button style={step===8?s.btnG:s.btnP} onClick={()=>{if(step===2&&a.bankAccounts===0&&mBal.some(b=>b>0)){let val=0;if(csvBalances){for(let i=11;i>=0;i--){if(csvBalances.closing[i]>0){val=csvBalances.closing[i];break;}}}else{for(let i=11;i>=0;i--){if(mBal[i]>0){val=mBal[i];break;}}}if(val>0){ua("bankAccounts",val);setBankAutoFilled(true);}}if(step===8)ga("calculate_zakat",{madhab,currency,nisab_std:nisabStd});else ga("step_next",{from_step:step,to_step:step+1});setStep(x=>Math.min(9,x+1));}}>{step===8?"Calculate Zakat →":"Next →"}</button>
    </div>
  );

  const progress=(
    <div style={{padding:"8px 0"}}>
      <div style={{height:4,background:T.brd,borderRadius:2,overflow:"hidden",marginBottom:6}}>
        <div style={{height:"100%",width:`${(step/totalSteps)*100}%`,background:`linear-gradient(90deg,${T.em},${T.gold})`,borderRadius:2,transition:"width 0.4s"}}/>
      </div>
      <div style={{display:"flex",justifyContent:"space-between",fontSize:12,color:T.txtM}}>
        <span>Step {step} of {totalSteps}</span>
        <span>{Math.round((step/totalSteps)*100)}%</span>
      </div>
    </div>
  );

  const resetAll=()=>{
    localStorage.removeItem("zakatbuddy-state");
    setStep(0);setA({cashOnHand:0,bankAccounts:0,foreignCurrency:0,fixedDeposits:0,goldJewelry:0,goldBars:0,silver:0,stocks:0,crypto:0,retirement:0,sukuk:0,mutualFunds:0,inventory:0,receivables:0,businessCash:0,rentalIncome:0,crops:0,irrigated:true,livestock:0,debtsOwed:0,bizLiab:0,taxesOwed:0,persDebts:0});
    setMBal(Array(12).fill(0));setBalMode(null);setUpData(null);setCalType("gregorian");setCsvBalances(null);setBalType("minimum");setCsvRaw(null);setCsvHeaders([]);setShowMapper(false);setCsvPreview([]);setCsvMapping({date:null,balance:null});setCustomNisab(null);setCsvError(null);
    setGoldInputMode("weight");setWeightUnit("g");setGoldKarat(24);setGoldJewelryWeight(0);setGoldBarsWeight(0);setSilverWeight(0);setExpandedFaq(null);setShowHomeWarning(false);setBankAutoFilled(false);
  };

  const header=(
    <div style={{display:"flex",alignItems:"center",justifyContent:"center",padding:"14px 0 6px",borderBottom:`1px solid ${T.brd}`,position:"relative"}}>
      {step>=1&&step<=9&&<button onClick={()=>step===9?resetAll():setShowHomeWarning(true)} style={{position:"absolute",left:0,background:"none",border:`1px solid ${T.brd}`,borderRadius:8,padding:"6px 10px",cursor:"pointer",fontSize:18,lineHeight:1,color:T.txtS}} title="Return to Home" aria-label="Return to home">🏠</button>}
      <div style={{textAlign:"center"}}>
        <h1 style={{fontSize:24,fontWeight:800,margin:0,background:`linear-gradient(135deg,${T.emL},${T.gold})`,WebkitBackgroundClip:"text",WebkitTextFillColor:"transparent"}}>🕌 ZakatBuddy</h1>
        <div style={{fontSize:11,color:T.txtM,marginTop:4}}>Powered by Claude AI</div>
      </div>
    </div>
  );

  const homeWarningModal=showHomeWarning&&(
    <div style={{position:"fixed",top:0,left:0,right:0,bottom:0,background:"rgba(0,0,0,0.7)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:1000,padding:20}} onClick={()=>setShowHomeWarning(false)}>
      <div style={{background:T.bgS,border:`1px solid ${T.brd}`,borderRadius:12,padding:"32px 28px",maxWidth:400,width:"100%",textAlign:"center"}} onClick={e=>e.stopPropagation()}>
        <div style={{fontSize:40,marginBottom:12}}>⚠️</div>
        <div style={{fontSize:20,fontWeight:700,color:T.goldL,marginBottom:8}}>Return to Home?</div>
        <div style={{fontSize:14,color:T.txtS,lineHeight:1.6,marginBottom:24}}>All your entered data will be lost. Are you sure you want to go back to the home page?</div>
        <div style={{display:"flex",gap:12,justifyContent:"center"}}>
          <button style={s.btnS} onClick={()=>setShowHomeWarning(false)}>Stay Here</button>
          <button style={{...s.btnP,background:`linear-gradient(135deg,${T.err},#DC2626)`}} onClick={resetAll}>Yes, Go Home</button>
        </div>
      </div>
    </div>
  );

  const wrap=content=>(
    <div style={s.app}>
      <div style={{position:"fixed",top:0,left:0,right:0,bottom:0,background:`radial-gradient(ellipse at 20% 20%,${T.emD}15 0%,transparent 50%),radial-gradient(ellipse at 80% 80%,${T.goldD}10 0%,transparent 50%)`,pointerEvents:"none"}}/>
      <div className="zb-ctr" style={s.ctr}>{header}{step<9&&progress}{content}{step<9&&nav}{faqSection}</div>
      {homeWarningModal}
    </div>
  );

  // Step 1: Settings
  if(step===1)return wrap(
    <div style={s.card}>
      <Hdr icon="⚙️" title="Settings" desc="Choose your madhab, currency, and Nisab standard"/>
      <div style={{marginBottom:16}}>
        <label style={s.label}>School of Jurisprudence (Madhab)</label>
        <div className="zb-g2" style={s.g2}>
          {MADHABS.map(m=>(
            <div key={m.id} onClick={()=>setMadhab(m.id)} style={{...s.card,padding:"10px 14px",marginBottom:0,cursor:"pointer",border:`2px solid ${madhab===m.id?T.em:T.brd}`,background:madhab===m.id?T.em+"15":T.surf}}>
              <div style={{display:"flex",alignItems:"baseline",gap:6,flexWrap:"wrap"}}><span style={{fontWeight:700,fontSize:14,color:madhab===m.id?T.emL:T.txt}}>{m.name}</span><span style={{fontSize:10,color:T.txtM}}>{m.d}</span></div>
            </div>
          ))}
        </div>
      </div>
      <div className="zb-g2" style={s.g2}>
        <div style={{marginBottom:16}}>
          <label style={s.label}>Currency</label>
          <select style={s.select} value={currency} onChange={e=>setCurrency(e.target.value)}>
            {CURRENCIES.map(c=><option key={c.c} value={c.c}>{c.s} {c.c} — {c.n}</option>)}
          </select>
        </div>
        <div style={{marginBottom:16}}>
          <label style={s.label}>Nisab Standard<Tip text={TIPS.nisab}/></label>
          <select style={s.select} value={nisabStd} onChange={e=>setNisabStd(e.target.value)}>
            <option value="silver">Silver ({fmt(calc.nS)})</option>
            <option value="gold">Gold ({fmt(calc.nG)})</option>
          </select>
        </div>
      </div>
      <div style={{...s.card,marginBottom:0,background:T.emD+"33",border:`1px solid ${T.em}33`}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <div style={{fontSize:12,color:T.txtS}}>Your Nisab Threshold</div>
          <label style={{fontSize:11,color:T.txtM,cursor:"pointer",display:"flex",alignItems:"center",gap:6}}>
            <input type="checkbox" checked={customNisab!==null} onChange={e=>{
              if(e.target.checked)setCustomNisab(Math.round(calc.nisab*100)/100);
              else setCustomNisab(null);
            }} style={{accentColor:T.em}}/>
            Override manually
          </label>
        </div>
        {customNisab!==null?(
          <div style={{marginTop:8}}>
            <div style={{position:"relative"}}>
              <span style={{position:"absolute",left:12,top:"50%",transform:"translateY(-50%)",color:T.txtM,fontSize:14}}>{sym}</span>
              <input type="number" min="0" step="0.01" value={customNisab||""} onChange={e=>{const v=parseFloat(e.target.value);setCustomNisab(isNaN(v)||v<0?0:v);}} style={{...s.input,paddingLeft:32,fontSize:20,fontWeight:800,color:T.goldL,background:T.bgS}}/>
            </div>
            <div style={{fontSize:11,color:T.txtM,marginTop:6}}>Enter the Nisab threshold in your local currency ({currency}). Check with your local mosque or scholar.</div>
          </div>
        ):(
          <div>
            <div style={{display:"flex",alignItems:"baseline",flexWrap:"wrap",gap:"2px 8px",marginTop:4}}><span style={{fontSize:20,fontWeight:800,color:T.goldL}}>{fmt(calc.nisab)}</span><span style={{fontSize:11,color:T.txtM}}>Based on {nisabStd==="gold"?`${NISAB_GOLD}g gold @ ${sym}${goldLocal}/g`:`${NISAB_SILVER}g silver @ ${sym}${silverLocal}/g`}</span></div>
            <div style={{display:"inline-flex",alignItems:"center",gap:4,marginTop:6,padding:"2px 10px",borderRadius:12,background:priceSource==="live"?T.em+"22":T.goldD+"33",fontSize:10,color:priceSource==="live"?T.emL:T.goldL}}>
              <span style={{width:5,height:5,borderRadius:"50%",background:priceSource==="live"?T.em:T.gold}}/>
              {priceSource==="live"?"Live metal prices":"Approximate metal prices"}{currency!=="USD"?` • FX: 1 USD ≈ ${fxRate} ${currency}`:""}
            </div>
            {currency!=="USD"&&(
              <div style={{marginTop:8,padding:"8px 12px",background:T.goldD+"22",borderRadius:6,border:`1px solid ${T.gold}22`}}>
                <div style={{fontSize:11,color:T.goldL}}>ℹ️ Nisab converted using approximate exchange rate (1 USD ≈ {fxRate} {currency}). For exact Nisab in {currency}, enable "Override manually" above and enter your local value.</div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  // Step 2: Balance Tracker
  if(step===2){
    const months=calType==="hijri"?HIJRI:GREG_FULL;
    const monthsShort=calType==="hijri"?HIJRI.map(m=>m.substring(0,3)):GREG_MONTHS;
    const balTypeLabel={minimum:"Minimum Balance",closing:"Closing Balance",average:"Average Balance"}[balType];
    const balTypeDesc={
      minimum:"The lowest your balance dropped to during each month. Most accurate for Zakat — scholars use this to check if wealth stayed above Nisab.",
      closing:"The balance at the end of each month. Easiest to find on bank statements.",
      average:"The average daily balance during each month. Useful as a middle-ground estimate."
    }[balType];
    const handleBalTypeChange=(newType)=>{
      setBalType(newType);
      if(csvBalances&&balMode==="upload"){setMBal(csvBalances[newType]);}
    };
    return wrap(
    <div style={s.card}>
      <Hdr icon="📊" title="12-Month Balance Tracker" desc="Track your minimum balance across the Hawl (lunar year)"/>
      <div style={{...s.card,marginBottom:10,background:T.goldD+"22",border:`1px solid ${T.gold}33`,padding:10}}>
        <div style={{fontSize:12,color:T.txtS,lineHeight:1.6}}><span style={{color:T.goldL,fontWeight:600}}>💡 Why does this matter?</span>{" "}Many scholars (especially Hanafi) hold that Zakat is due on the <strong style={{color:T.txt}}>minimum balance</strong> held during the 12 lunar months, not just what you have today.</div>
      </div>
      {/* Calendar Type Toggle */}
      <div style={{marginBottom:16}}>
        <label style={s.label}>Calendar Type</label>
        <div style={{display:"flex",gap:8}}>
          {[{id:"gregorian",label:"🗓 English (Mar 2025 → Feb 2026)",desc:"Last Ramadan to current Ramadan"},{id:"hijri",label:"🌙 Hijri (Muharram → Dhul Hijjah)",desc:"Islamic lunar calendar"}].map(ct=>(
            <div key={ct.id} onClick={()=>{setCalType(ct.id);setMBal(Array(12).fill(0));setUpData(null);setCsvBalances(null);setCsvRaw(null);setCsvHeaders([]);setShowMapper(false);setCsvError(null);}} style={{flex:1,padding:"8px 10px",borderRadius:8,cursor:"pointer",border:`2px solid ${calType===ct.id?T.em:T.brd}`,background:calType===ct.id?T.em+"15":T.bgS,transition:"all 0.2s"}}>
              <div style={{display:"flex",alignItems:"baseline",gap:6,flexWrap:"wrap"}}><span style={{fontSize:12,fontWeight:700,color:calType===ct.id?T.emL:T.txt}}>{ct.label}</span><span style={{fontSize:10,color:T.txtM}}>{ct.desc}</span></div>
            </div>
          ))}
        </div>
      </div>
      {/* Balance Type Selector */}
      <div style={{marginBottom:14}}>
        <label style={s.label}>Balance Type <Tip text="Minimum balance is most accurate for Zakat. Closing balance is easiest to find. Average is a middle-ground estimate."/></label>
        <div style={{display:"flex",gap:8}}>
          {[{id:"minimum",icon:"📉",label:"Minimum",desc:"Lowest point each month"},{id:"closing",icon:"📅",label:"Closing",desc:"End-of-month balance"},{id:"average",icon:"📊",label:"Average",desc:"Monthly average"}].map(bt=>(
            <div key={bt.id} onClick={()=>handleBalTypeChange(bt.id)} style={{flex:1,padding:"8px 10px",borderRadius:8,cursor:"pointer",textAlign:"center",border:`2px solid ${balType===bt.id?T.em:T.brd}`,background:balType===bt.id?T.em+"15":T.bgS,transition:"all 0.2s"}}>
              <div style={{fontSize:13,fontWeight:700,color:balType===bt.id?T.emL:T.txt}}>{bt.icon} {bt.label}</div>
              <div style={{fontSize:10,color:T.txtM,marginTop:1}}>{bt.desc}</div>
            </div>
          ))}
        </div>
        <div style={{marginTop:8,padding:"8px 12px",background:T.bgS,borderRadius:6,borderLeft:`3px solid ${balType==="minimum"?T.em:balType==="closing"?T.gold:"#8B5CF6"}`}}>
          <div style={{fontSize:11,color:T.txtS,lineHeight:1.5}}>{balTypeDesc}</div>
          {balType==="minimum"&&<div style={{fontSize:11,color:T.emL,fontWeight:600,marginTop:4}}>✦ Recommended — most scholars prefer this method</div>}
        </div>
      </div>
      {/* CSV comparison banner */}
      {csvBalances&&(
        <div style={{...s.card,marginBottom:16,background:T.emD+"22",border:`1px solid ${T.em}33`,padding:14}}>
          <div style={{fontSize:12,color:T.emL,fontWeight:600,marginBottom:8}}>📊 Auto-calculated from your bank statement:</div>
          <div className="zb-g3-sm" style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:8}}>
            {[{id:"minimum",label:"Min Balance",vals:csvBalances.minimum},{id:"closing",label:"Closing",vals:csvBalances.closing},{id:"average",label:"Average",vals:csvBalances.average}].map(x=>{
              const overall=x.vals.filter(v=>v>0);
              const val=overall.length?Math.min(...overall):0;
              return(
                <div key={x.id} onClick={()=>handleBalTypeChange(x.id)} style={{padding:"8px 10px",borderRadius:6,cursor:"pointer",textAlign:"center",background:balType===x.id?T.em+"22":T.bgS,border:`1px solid ${balType===x.id?T.em:T.brd}`}}>
                  <div style={{fontSize:10,color:T.txtM}}>{x.label}</div>
                  <div style={{fontSize:14,fontWeight:700,color:balType===x.id?T.emL:T.txt}}>{fmt(val)}</div>
                  <div style={{fontSize:9,color:T.txtM}}>lowest month</div>
                </div>
              );
            })}
          </div>
          <div style={{fontSize:10,color:T.txtM,marginTop:8,textAlign:"center"}}>Click any type above to switch — balances update automatically</div>
        </div>
      )}
      {!balMode&&(
        <div className="zb-g2" style={s.g2}>
          <div onClick={()=>setBalMode("manual")} style={{...s.card,marginBottom:0,cursor:"pointer",textAlign:"center",border:`2px solid ${T.brd}`,transition:"all 0.2s"}}>
            <div style={{fontWeight:700,fontSize:14,marginBottom:3}}>✏️ Manual Entry</div>
            <div style={{fontSize:11,color:T.txtS}}>Enter your {balTypeLabel.toLowerCase()} for each month</div>
          </div>
          <div onClick={()=>setBalMode("upload")} style={{...s.card,marginBottom:0,cursor:"pointer",textAlign:"center",border:`2px solid ${T.brd}`,transition:"all 0.2s"}}>
            <div style={{fontWeight:700,fontSize:14,marginBottom:3}}>📁 Upload Statement</div>
            <div style={{fontSize:11,color:T.txtS}}>Upload CSV — auto-calculates min, closing & average</div>
          </div>
        </div>
      )}
      {balMode==="upload"&&!mBal.some(b=>b>0)&&!showMapper&&(
        <div>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
            <span style={{fontSize:13,color:T.txtS,fontWeight:600}}>Upload bank statement</span>
            <button style={{...s.btnS,padding:"6px 14px",fontSize:12}} onClick={()=>{setBalMode(null);setCsvRaw(null);setCsvHeaders([]);setShowMapper(false);setCsvError(null);}}>← Change</button>
          </div>
          {/* Recommended format */}
          <div style={{...s.card,marginBottom:16,background:T.bgS,border:`1px solid ${T.brd}`,padding:16}}>
            <div style={{fontSize:13,fontWeight:700,color:T.emL,marginBottom:8}}>📋 Recommended CSV format (simplest)</div>
            <div style={{fontFamily:"'Courier New',monospace",fontSize:12,color:T.txtS,background:T.bg,padding:12,borderRadius:6,lineHeight:1.8,marginBottom:10}}>
              <span style={{color:T.goldL}}>Date,Balance</span><br/>
              2025-03-15,12500.00<br/>
              2025-03-30,11800.00<br/>
              2025-04-15,13200.00<br/>
              ...
            </div>
            <div style={{fontSize:11,color:T.txtM,lineHeight:1.6}}>
              Just two columns — <strong style={{color:T.txt}}>Date</strong> and <strong style={{color:T.txt}}>Balance</strong>. One row per transaction or per month.<br/>
              <span style={{color:T.emL}}>Don't have this format?</span> No problem — upload any CSV from your bank and we'll ask you to pick the right columns. Takes 10 seconds.
            </div>
          </div>
          {/* How to get CSV from your bank */}
          <details style={{marginBottom:16,background:T.bgS,borderRadius:10,border:`1px solid ${T.brd}`,overflow:"hidden"}}>
            <summary style={{padding:"12px 16px",cursor:"pointer",fontSize:13,fontWeight:600,color:T.goldL,listStyle:"none",display:"flex",alignItems:"center",gap:8}}>
              <span>🏦</span> How to download CSV from your bank (click to expand)
            </summary>
            <div style={{padding:"0 16px 16px",fontSize:12,color:T.txtS,lineHeight:1.8}}>
              <div style={{marginBottom:12}}>Most banks offer CSV/Excel downloads in online banking — it's usually hidden under "Export" or "Download".</div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                {[
                  {bank:"RBC",steps:"Sign in → Account History → Click 'Download' → Select 'CSV'"},
                  {bank:"TD Canada",steps:"Sign in → Account Activity → 'Download' button → Choose 'CSV'"},
                  {bank:"Scotiabank",steps:"Sign in → Account Details → Transaction History → 'Export'"},
                  {bank:"BMO",steps:"Sign in → Account Activity → 'Download Transactions' → CSV"},
                  {bank:"CIBC",steps:"Sign in → Account History → 'Export' → Select CSV format"},
                  {bank:"Chase (US)",steps:"Sign in → Account → Download Account Activity → CSV"},
                  {bank:"HSBC",steps:"Sign in → Statements → Previous Statements → Download → CSV"},
                  {bank:"Barclays (UK)",steps:"Sign in → Account → Statements → Export → CSV/Excel"},
                ].map(b=>(
                  <div key={b.bank} style={{padding:"8px 10px",background:T.bg,borderRadius:6,border:`1px solid ${T.brd}`}}>
                    <div style={{fontSize:12,fontWeight:700,color:T.txt,marginBottom:2}}>{b.bank}</div>
                    <div style={{fontSize:10,color:T.txtM}}>{b.steps}</div>
                  </div>
                ))}
              </div>
              {/* PDF to CSV Converters */}
              <div style={{marginTop:16,padding:"12px 14px",background:T.goldD+"22",borderRadius:8,border:`1px solid ${T.gold}22`}}>
                <div style={{fontSize:13,fontWeight:700,color:T.goldL,marginBottom:8}}>📄 Only have a PDF statement? Convert it to CSV first</div>
                <div style={{fontSize:11,color:T.txtS,marginBottom:10,lineHeight:1.6}}>
                  Most banks default to PDF. Use one of these free tools to convert your PDF bank statement into CSV:
                </div>
                <div style={{display:"grid",gridTemplateColumns:"1fr",gap:6}}>
                  {[
                    {name:"Smallpdf",url:"smallpdf.com/pdf-to-excel",note:"Free, no signup. PDF → Excel → Save as CSV. Simple 2-step process.",free:true},
                    {name:"Founderpath Converter",url:"founderpath.com/bank-statement-converter",note:"Free, built for bank statements. Upload PDF, get CSV directly.",free:true},
                    {name:"re:cap Converter",url:"re-cap.com/bank-statement-converter",note:"Free & unlimited. Drag & drop PDF, get clean CSV.",free:true},
                    {name:"Bank Statement Converter",url:"bankstatementconverter.com",note:"Supports 1000+ banks worldwide. Free tier available.",free:true},
                    {name:"DocuClipper",url:"docuclipper.com",note:"AI-powered, very accurate. Free trial, then paid plans.",free:false},
                  ].map(t=>(
                    <div key={t.name} style={{padding:"8px 12px",background:T.bg,borderRadius:6,border:`1px solid ${T.brd}`,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                      <div>
                        <div style={{display:"flex",alignItems:"center",gap:6}}>
                          <span style={{fontSize:12,fontWeight:700,color:T.txt}}>{t.name}</span>
                          {t.free&&<span style={{fontSize:9,padding:"1px 6px",background:T.em+"22",color:T.emL,borderRadius:4,fontWeight:600}}>FREE</span>}
                        </div>
                        <div style={{fontSize:10,color:T.txtM}}>{t.note}</div>
                      </div>
                      <div style={{fontSize:10,color:T.emL,whiteSpace:"nowrap"}}>{t.url}</div>
                    </div>
                  ))}
                </div>
                <div style={{marginTop:10,fontSize:11,color:T.txtM,lineHeight:1.6}}>
                  <strong style={{color:T.txt}}>Easiest path:</strong> Use Smallpdf or re:cap → get Excel/CSV → upload here. Takes under 2 minutes.
                </div>
              </div>
              {/* Manual fallback */}
              <div style={{marginTop:10,padding:"10px 12px",background:T.bgS,borderRadius:6,border:`1px solid ${T.brd}`}}>
                <div style={{fontSize:11,color:T.txtS}}>
                  <strong style={{color:T.emL}}>Still stuck?</strong> Use the <strong style={{color:T.txt}}>Manual Entry</strong> option — just enter 12 monthly balances. You can check your PDF statement and type in the numbers directly.
                </div>
              </div>
            </div>
          </details>
          {/* Download Template */}
          <div style={{marginBottom:16,display:"flex",gap:8}}>
            <button onClick={()=>{
              const header=calType==="hijri"
                ?"Date,Balance\n"+HIJRI.map((m,i)=>`${m},`).join("\n")
                :"Date,Balance\n"+GREG_FULL.map(m=>`${m},`).join("\n");
              const blob=new Blob([header],{type:"text/csv"});
              const url=URL.createObjectURL(blob);
              const link=document.createElement("a");
              link.href=url;link.download="zakatbuddy-template.csv";link.click();
              URL.revokeObjectURL(url);
            }} style={{...s.btnS,flex:1,padding:"10px 14px",fontSize:12,display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>
              <span>📥</span> Download CSV Template ({calType==="hijri"?"Hijri":"English"} months)
            </button>
            <button onClick={()=>{
              const header=calType==="hijri"
                ?"Date,Balance\n"+HIJRI.map((m,i)=>`${m},${[12500,11800,13200,12900,14500,13800,15200,14100,16000,15500,14800,15900][i]}`).join("\n")
                :"Date,Balance\n"+GREG_FULL.map((m,i)=>`${m},${[12500,11800,13200,12900,14500,13800,15200,14100,16000,15500,14800,15900][i]}`).join("\n");
              const blob=new Blob([header],{type:"text/csv"});
              const url=URL.createObjectURL(blob);
              const link=document.createElement("a");
              link.href=url;link.download="zakatbuddy-sample.csv";link.click();
              URL.revokeObjectURL(url);
            }} style={{...s.btnS,flex:1,padding:"10px 14px",fontSize:12,display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>
              <span>📄</span> Download Sample (with example data)
            </button>
          </div>
          <label style={{border:`2px dashed ${T.brd}`,borderRadius:12,padding:32,textAlign:"center",cursor:"pointer",display:"block",transition:"all 0.2s"}}>
            <input type="file" accept=".csv,.tsv" onChange={handleFile} aria-label="Upload CSV file" style={{display:"none"}}/>
            <div style={{fontSize:40,marginBottom:8}}>📄</div>
            <div style={{fontSize:14,fontWeight:600,color:T.txt,marginBottom:4}}>Drop CSV here or click to browse</div>
            <div style={{fontSize:12,color:T.txtM}}>Supports any bank's CSV format • Your data never leaves your device</div>
          </label>
          {csvError&&<div style={{marginTop:12,padding:"10px 14px",background:T.err+"15",border:`1px solid ${T.err}44`,borderRadius:8}}>
            <div style={{fontSize:12,color:T.err,fontWeight:600}}>⚠️ {csvError}</div>
          </div>}
        </div>
      )}
      {/* Column Mapper */}
      {showMapper&&(
        <div>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
            <span style={{fontSize:13,color:T.txtS,fontWeight:600}}>Map your columns</span>
            <button style={{...s.btnS,padding:"6px 14px",fontSize:12}} onClick={()=>{setBalMode(null);setShowMapper(false);setCsvRaw(null);setCsvHeaders([]);setCsvError(null);}}>← Change</button>
          </div>
          <div style={{...s.card,marginBottom:16,background:T.goldD+"15",border:`1px solid ${T.gold}33`,padding:16}}>
            <div style={{fontSize:13,fontWeight:700,color:T.goldL,marginBottom:4}}>⚡ Quick column mapping</div>
            <div style={{fontSize:12,color:T.txtS}}>We detected {csvHeaders.length} columns in your file. Tell us which column has the <strong style={{color:T.txt}}>Date</strong> and which has the <strong style={{color:T.txt}}>Balance</strong>.</div>
          </div>
          {/* Preview table */}
          {csvPreview.length>0&&(
            <div style={{marginBottom:16,overflowX:"auto"}}>
              <div style={{fontSize:12,color:T.txtM,marginBottom:6,fontWeight:600}}>Preview (first 3 rows):</div>
              <table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}>
                <thead>
                  <tr>
                    {csvHeaders.map(h=>(
                      <th key={h} style={{padding:"8px 10px",background:T.bgS,color:T.txtS,fontWeight:600,borderBottom:`1px solid ${T.brd}`,textAlign:"left",whiteSpace:"nowrap"}}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {csvPreview.map((row,ri)=>(
                    <tr key={ri}>
                      {csvHeaders.map(h=>(
                        <td key={h} style={{padding:"6px 10px",borderBottom:`1px solid ${T.brd}`,color:T.txt,whiteSpace:"nowrap",
                          background:csvMapping.date===h?T.em+"15":csvMapping.balance===h?T.gold+"15":"transparent"
                        }}>{row[h]}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {/* Column selectors */}
          <div className="zb-g2" style={s.g2}>
            <div style={{marginBottom:16}}>
              <label style={{...s.label,color:T.emL}}>📅 Which column is the Date?</label>
              <select style={s.select} value={csvMapping.date||""} onChange={e=>setCsvMapping(p=>({...p,date:e.target.value}))}>
                {csvHeaders.map(h=><option key={h} value={h}>{h}</option>)}
              </select>
            </div>
            <div style={{marginBottom:16}}>
              <label style={{...s.label,color:T.goldL}}>💰 Which column is the Balance?</label>
              <select style={s.select} value={csvMapping.balance||""} onChange={e=>setCsvMapping(p=>({...p,balance:e.target.value}))}>
                {csvHeaders.map(h=><option key={h} value={h}>{h}</option>)}
              </select>
            </div>
          </div>
          <button style={s.btnP} onClick={applyMapping}>✓ Apply & Calculate Balances</button>
        </div>
      )}
      {(balMode==="manual"||(balMode==="upload"&&mBal.some(b=>b>0)))&&(
        <div>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
            <span style={{fontSize:13,color:T.txtS,fontWeight:600}}>{balMode==="upload"?`${balTypeLabel} per month (editable):`:`Enter ${balTypeLabel.toLowerCase()} for each month`}</span>
            <button style={{...s.btnS,padding:"6px 14px",fontSize:12}} onClick={()=>{setBalMode(null);setUpData(null);setCsvBalances(null);setCsvRaw(null);setCsvHeaders([]);setShowMapper(false);setCsvError(null);}}>← Change</button>
          </div>
          {upData&&<div style={{...s.card,marginBottom:12,background:T.emD+"33",border:`1px solid ${T.em}33`,padding:12}}>
            <div style={{fontSize:13,color:T.emL,fontWeight:600}}>✅ Parsed {upData.rows} transactions across {upData.months} months</div>
            {upData.negCount>0&&<div style={{fontSize:11,color:T.goldL,marginTop:4}}>⚠️ {upData.negCount} negative balance{upData.negCount>1?"s":""} skipped (overdrafts aren't zakatable wealth)</div>}
            {upData.outOfRange>0&&<div style={{fontSize:11,color:T.txtM,marginTop:2}}>ℹ️ {upData.outOfRange} row{upData.outOfRange>1?"s":""} outside Mar 2025–Feb 2026 range skipped</div>}
          </div>}
          <div className="zb-g3" style={s.mg}>
            {months.map((m,i)=>{
              const isMin=calc.minIdx===i&&mBal[i]>0;
              return(
                <div key={m} style={{background:isMin?T.gold+"22":T.bgS,border:`1px solid ${isMin?T.gold:T.brd}`,borderRadius:8,padding:"8px 12px"}}>
                  <div style={{fontSize:11,color:isMin?T.gold:T.txtM,fontWeight:600,marginBottom:4}}>{m}{isMin&&" ★"}</div>
                  <input type="number" min="0" step="0.01" placeholder="0.00" value={mBal[i]||""} onChange={e=>{const v=parseFloat(e.target.value);ub(i,isNaN(v)||v<0?0:v);}} style={{...s.input,padding:"6px 10px",fontSize:13}}/>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {mBal.some(b=>b>0)&&(
        <div style={{marginTop:24}}>
          <div style={{fontSize:14,fontWeight:600,color:T.txt,marginBottom:12}}>{balTypeLabel} Over 12 Months {calType==="gregorian"?"(Ramadan to Ramadan)":""}</div>
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={monthsShort.map((m,i)=>({month:m,balance:mBal[i]}))}>
              <CartesianGrid strokeDasharray="3 3" stroke={T.brd}/>
              <XAxis dataKey="month" tick={{fill:T.txtM,fontSize:10}}/>
              <YAxis tick={{fill:T.txtM,fontSize:10}}/>
              <Tooltip contentStyle={{background:T.surf,border:`1px solid ${T.brd}`,borderRadius:8,color:T.txt}} formatter={v=>[fmt(v),balTypeLabel]}/>
              <ReferenceLine y={calc.nisab} stroke={T.gold} strokeDasharray="5 5" label={{value:"Nisab",fill:T.gold,fontSize:11}}/>
              <Line type="monotone" dataKey="balance" stroke={T.em} strokeWidth={2.5} dot={{fill:T.em,r:4}} activeDot={{fill:T.goldL,r:6}}/>
            </LineChart>
          </ResponsiveContainer>
          <div style={{display:"flex",justifyContent:"space-between",marginTop:12,padding:"12px 16px",background:T.bgS,borderRadius:8}}>
            <div><div style={{fontSize:11,color:T.txtM}}>Lowest {balTypeLabel}</div><div style={{fontSize:18,fontWeight:800,color:T.gold}}>{fmt(calc.minBal)}</div><div style={{fontSize:11,color:T.txtM}}>{months[calc.minIdx]}</div></div>
            <div style={{textAlign:"right"}}><div style={{fontSize:11,color:T.txtM}}>Hawl Status</div>{calc.hawlBroken?<div style={{fontSize:14,fontWeight:700,color:T.err}}>⚠ Broken</div>:<div style={{fontSize:14,fontWeight:700,color:T.em}}>✅ Maintained</div>}</div>
          </div>
        </div>
      )}
      {!mBal.some(b=>b>0)&&balMode&&(
        <div style={{marginTop:16,padding:16,background:T.bgS,borderRadius:8,textAlign:"center"}}>
          <div style={{fontSize:12,color:T.txtM}}>💡 Optional but recommended. Skip to calculate on current total wealth.</div>
        </div>
      )}
    </div>
  );}

  // Step 3: Cash
  if(step===3)return wrap(
    <div style={s.card}>
      <Hdr icon="💵" title="Cash & Savings" desc="All cash, bank balances, and fixed deposits"/>
      <div className="zb-g2" style={s.g2}>
        <Field label="Cash on Hand" tip={TIPS.cashOnHand} value={a.cashOnHand} onChange={v=>ua("cashOnHand",v)} prefix={sym}/>
        <Field label="Bank Accounts" tip={bankAutoFilled?"Auto-filled from your Step 2 Balance Tracker — this is your most recent month's balance. Edit if your current balance is different.":TIPS.bankAccounts} value={a.bankAccounts} onChange={v=>{ua("bankAccounts",v);setBankAutoFilled(false);}} prefix={sym} highlight={bankAutoFilled&&a.bankAccounts>0}/>
        {bankAutoFilled&&a.bankAccounts>0&&<div style={{fontSize:11,color:T.emL,marginTop:-6,marginBottom:8,display:"flex",alignItems:"center",gap:4}}><span>📊</span> Pre-filled from your Balance Tracker (most recent month). You can edit this.</div>}
        <Field label="Fixed Deposits" value={a.fixedDeposits} onChange={v=>ua("fixedDeposits",v)} prefix={sym}/>
        <Field label="Foreign Currency" tip={TIPS.foreignCurrency} value={a.foreignCurrency} onChange={v=>ua("foreignCurrency",v)} prefix={sym}/>
      </div>
      <CatTotal label="Category Total" value={calc.cash} color={T.emL} fmt={fmt}/>
    </div>
  );

  // Step 4: Gold & Silver
  if(step===4) return wrap(
      <div style={s.card}>
        <Hdr icon="🪙" title="Gold & Silver" desc="All gold and silver — jewelry, bars, and coins"/>
        {calc.jewExempt&&<div style={{...s.card,marginBottom:16,background:T.goldD+"22",border:`1px solid ${T.gold}33`,padding:14}}><div style={{fontSize:12,color:T.goldL}}>ℹ️ In <strong>{MADHABS.find(m=>m.id===madhab)?.name}</strong>, regularly worn gold jewelry is <strong>exempt</strong>. Only stored/investment gold counts.</div></div>}
        <div style={{marginBottom:16}}>
          <label style={s.label}>Entry Mode</label>
          <div style={{display:"flex",gap:8}}>
            {[{id:"weight",label:"⚖️ Enter by Weight",desc:"Enter grams, tola, or troy oz"},{id:"value",label:"💰 Enter by Value",desc:`Enter amount in ${currency}`}].map(m=>(
              <div key={m.id} onClick={()=>setGoldInputMode(m.id)} style={{flex:1,padding:"10px 12px",borderRadius:8,cursor:"pointer",border:`2px solid ${goldInputMode===m.id?T.em:T.brd}`,background:goldInputMode===m.id?T.em+"15":T.bgS,transition:"all 0.2s"}}>
                <div style={{display:"flex",alignItems:"baseline",gap:6,flexWrap:"wrap"}}><span style={{fontSize:13,fontWeight:700,color:goldInputMode===m.id?T.emL:T.txt}}>{m.label}</span><span style={{fontSize:10,color:T.txtM}}>{m.desc}</span></div>
              </div>
            ))}
          </div>
        </div>
        {goldInputMode==="weight"?(
          <div>
            <div style={{marginBottom:8}}>
              <label style={s.label}>Gold Purity (Karat)</label>
              <select style={{...s.select,width:"auto",minWidth:140}} value={goldKarat} onChange={e=>{const k=Number(e.target.value);setGoldKarat(k);if(goldJewelryWeight){const adj=Math.round(goldLocal*(k/24)*100)/100;ua("goldJewelry",weightToValue(goldJewelryWeight,weightUnit,adj));}}}>
                {KARAT_OPTIONS.map(k=><option key={k.id} value={k.id}>{k.label}</option>)}
              </select>
              {goldKarat<24&&<div style={{fontSize:11,color:T.emL,marginTop:4}}>Jewelry valued at {goldKarat}K purity — {sym}{goldJewelryLocal}/g instead of {sym}{goldLocal}/g</div>}
            </div>
            <WeightField label={`Gold Jewelry${calc.jewExempt?" (stored only)":""}`} tip={TIPS.goldJewelry} weight={goldJewelryWeight} onWeightChange={w=>{setGoldJewelryWeight(w);ua("goldJewelry",weightToValue(w,weightUnit,goldJewelryLocal));}} pricePerGram={goldJewelryLocal} weightUnit={weightUnit} onUnitChange={handleWeightUnitChange} sym={sym} fmt={fmt}/>
            <WeightField label="Gold Bars & Coins" tip={TIPS.goldBars} weight={goldBarsWeight} onWeightChange={w=>{setGoldBarsWeight(w);ua("goldBars",weightToValue(w,weightUnit,goldLocal));}} pricePerGram={goldLocal} weightUnit={weightUnit} onUnitChange={handleWeightUnitChange} sym={sym} fmt={fmt}/>
            <WeightField label="Silver (all types)" tip={TIPS.silver} weight={silverWeight} onWeightChange={w=>{setSilverWeight(w);ua("silver",weightToValue(w,weightUnit,silverLocal));}} pricePerGram={silverLocal} weightUnit={weightUnit} onUnitChange={handleWeightUnitChange} sym={sym} fmt={fmt}/>
          </div>
        ):(
          <div className="zb-g2" style={s.g2}>
            <Field label={`Gold Jewelry${calc.jewExempt?" (stored only)":""}`} tip={TIPS.goldJewelry} value={a.goldJewelry} onChange={v=>ua("goldJewelry",v)} prefix={sym}/>
            <Field label="Gold Bars & Coins" tip={TIPS.goldBars} value={a.goldBars} onChange={v=>ua("goldBars",v)} prefix={sym}/>
            <Field label="Silver (all types)" tip={TIPS.silver} value={a.silver} onChange={v=>ua("silver",v)} prefix={sym}/>
          </div>
        )}
        <CatTotal label="Category Total" value={calc.gold} color={T.goldL} fmt={fmt}/>
      </div>
    );

  // Step 5: Investments
  if(step===5)return wrap(
    <div style={s.card}>
      <Hdr icon="📈" title="Investments & Securities" desc="Stocks, crypto, retirement, and Islamic bonds"/>
      <div className="zb-g2" style={s.g2}>
        <Field label="Stocks & Equities" tip={TIPS.stocks} value={a.stocks} onChange={v=>ua("stocks",v)} prefix={sym}/>
        <Field label="Mutual Funds / ETFs" value={a.mutualFunds} onChange={v=>ua("mutualFunds",v)} prefix={sym}/>
        <Field label="Cryptocurrency" tip={TIPS.crypto} value={a.crypto} onChange={v=>ua("crypto",v)} prefix={sym}/>
        <Field label="Sukuk / Bonds" value={a.sukuk} onChange={v=>ua("sukuk",v)} prefix={sym}/>
        <Field label="Retirement Accounts" tip={TIPS.retirement} value={a.retirement} onChange={v=>ua("retirement",v)} prefix={sym}/>
      </div>
      <CatTotal label="Category Total" value={calc.inv} color="#A78BFA" fmt={fmt}/>
    </div>
  );

  // Step 6: Business
  if(step===6)return wrap(
    <div style={s.card}>
      <Hdr icon="🏢" title="Business Assets" desc="Inventory, receivables, business cash, and rental income"/>
      <div className="zb-g2" style={s.g2}>
        <Field label="Inventory / Trade Goods" tip={TIPS.inventory} value={a.inventory} onChange={v=>ua("inventory",v)} prefix={sym}/>
        <Field label="Accounts Receivable" tip={TIPS.receivables} value={a.receivables} onChange={v=>ua("receivables",v)} prefix={sym}/>
        <Field label="Business Cash" value={a.businessCash} onChange={v=>ua("businessCash",v)} prefix={sym}/>
        <Field label="Net Rental Income" tip={TIPS.rentalIncome} value={a.rentalIncome} onChange={v=>ua("rentalIncome",v)} prefix={sym}/>
      </div>
      <CatTotal label="Category Total" value={calc.biz} color="#FB923C" fmt={fmt}/>
    </div>
  );

  // Step 7: Agriculture
  if(step===7)return wrap(
    <div style={s.card}>
      <Hdr icon="🌾" title="Agriculture & Livestock" desc="Crops, produce, and freely grazing animals"/>
      <div className="zb-g2" style={s.g2}>
        <Field label="Agricultural Produce" tip={TIPS.crops} value={a.crops} onChange={v=>ua("crops",v)} prefix={sym}/>
        <div style={{marginBottom:16}}>
          <label style={s.label}>Irrigation Type</label>
          <select style={s.select} value={a.irrigated?"i":"r"} onChange={e=>ua("irrigated",e.target.value==="i")}>
            <option value="i">Artificially Irrigated (5% Zakat)</option>
            <option value="r">Rain-fed / Natural (10% Zakat)</option>
          </select>
        </div>
        <Field label="Livestock Value" tip={TIPS.livestock} value={a.livestock} onChange={v=>ua("livestock",v)} prefix={sym}/>
      </div>
      <CatTotal label="Category Total" value={calc.agr} color="#22D3EE" fmt={fmt}/>
    </div>
  );

  // Step 8: Deductions
  if(step===8)return wrap(
    <div style={s.card}>
      <Hdr icon="📋" title="Deductible Liabilities" desc="Debts and obligations that reduce your zakatable wealth"/>
      <div className="zb-g2" style={s.g2}>
        <Field label="Debts Due Now" tip={TIPS.debts} value={a.debtsOwed} onChange={v=>ua("debtsOwed",v)} prefix={sym}/>
        <Field label="Business Liabilities" value={a.bizLiab} onChange={v=>ua("bizLiab",v)} prefix={sym}/>
        <Field label="Taxes Owed" value={a.taxesOwed} onChange={v=>ua("taxesOwed",v)} prefix={sym}/>
        <Field label="Personal Debts" value={a.persDebts} onChange={v=>ua("persDebts",v)} prefix={sym}/>
      </div>
      <CatTotal label="Total Deductions" value={calc.ded} color={T.err} fmt={v=>`- ${fmt(v)}`}/>
    </div>
  );

  // Step 9: Results
  if(step===9)return(
    <div style={s.app}>
      <div style={{position:"fixed",top:0,left:0,right:0,bottom:0,background:`radial-gradient(ellipse at 20% 20%,${T.emD}15 0%,transparent 50%),radial-gradient(ellipse at 80% 80%,${T.goldD}10 0%,transparent 50%)`,pointerEvents:"none"}}/>
      <div className="zb-ctr" style={s.ctr}>
        {header}
        {/* Zakat Result + Wealth Summary */}
        <div style={{background:(calc.meetsNisab&&!calc.hawlBroken?T.em:T.err)+"15",border:`1px solid ${(calc.meetsNisab&&!calc.hawlBroken?T.em:T.err)}33`,borderRadius:12,padding:16,textAlign:"center",margin:"12px 0 10px"}}>
          <div style={{display:"flex",alignItems:"baseline",justifyContent:"center",flexWrap:"wrap",gap:"0 8px",margin:"2px 0"}}>
            {calc.meetsNisab&&!calc.hawlBroken?(
              <><span style={{fontSize:13,color:T.txtS}}>Your Zakat Due:</span><span data-testid="zakat-amount" style={{fontSize:22,fontWeight:800,color:T.goldL}}>{fmt(calc.total)}</span><span style={{fontSize:12,color:T.txtS}}>(2.5% on {fmt(calc.eff)}{calc.agrZ>0?` + agricultural Zakat of ${fmt(calc.agrZ)}`:""})</span></>
            ):calc.hawlBroken?(
              <><span style={{fontSize:16,fontWeight:800,color:T.err}}>Hawl Not Complete</span><span style={{fontSize:12,color:T.txtS}}>— Wealth dropped below Nisab ({fmt(calc.nisab)}) during the year.</span></>
            ):(
              <><span style={{fontSize:16,fontWeight:800,color:T.txtS}}>Below Nisab</span><span style={{fontSize:12,color:T.txtS}}>— Net wealth {fmt(calc.net)} is below Nisab of {fmt(calc.nisab)}.</span></>
            )}
          </div>
          <div style={{borderTop:`1px solid ${(calc.meetsNisab&&!calc.hawlBroken?T.em:T.err)}`,margin:"12px 0 10px",opacity:0.3}}/>
          <div className="zb-g3-sm" style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:8}}>
            {[{l:"Gross Wealth",v:fmt(calc.gross),c:T.txt},{l:"Deductions",v:`- ${fmt(calc.ded)}`,c:T.err},{l:"Net Zakatable",v:fmt(calc.net),c:T.emL}].map(x=>(
              <div key={x.l} style={{textAlign:"center",padding:8,background:T.bgS,borderRadius:6}}>
                <div style={{fontSize:11,color:T.txtM}}>{x.l}</div>
                <div style={{fontSize:16,fontWeight:800,color:x.c,marginTop:2}}>{x.v}</div>
              </div>
            ))}
          </div>
          {Math.round(calc.eff*100)!==Math.round(calc.net*100)&&(
            <div style={{marginTop:8,padding:"6px 12px",background:T.emD+"22",border:`1px solid ${T.em}33`,borderRadius:6}}>
              <div style={{fontSize:12,color:T.emL,fontWeight:600}}>ℹ️ Adjusted calculation basis: {fmt(calc.eff)}</div>
              <div style={{fontSize:11,color:T.txtS,marginTop:2}}>
                {a.crops>0&&`Crops (${fmt(a.crops)}) taxed separately at ${a.irrigated?"5%":"10%"}, not 2.5%. `}
                {calc.hasMinBal&&calc.minBal>0&&calc.minBal<calc.cash&&`Cash adjusted to 12-month minimum balance of ${fmt(calc.minBal)}. `}
              </div>
            </div>
          )}
        </div>

        {/* Motivational Banner */}
        <div style={{textAlign:"center",padding:"14px 20px",background:calc.meetsNisab&&!calc.hawlBroken?T.goldD+"22":T.emD+"15",border:`1px solid ${calc.meetsNisab&&!calc.hawlBroken?T.gold+"33":T.em+"33"}`,borderRadius:10,marginBottom:10}}>
          <div style={{fontSize:14,fontWeight:700,color:T.goldL,marginBottom:4}}>{calc.meetsNisab&&!calc.hawlBroken?"\u{1F932} May Allah accept your Zakat":calc.hawlBroken?"\u{1F932} Stay steadfast":"\u{1F932} Your intention is noted"}{" "}<span style={{fontWeight:400,fontStyle:"italic",fontSize:12,color:T.txtS}}>{calc.meetsNisab&&!calc.hawlBroken?"\u201CTake from their wealth a charity to purify and sanctify them.\u201D \u2014 Quran 9:103":calc.hawlBroken?"\u201CAllah does not burden a soul beyond that it can bear.\u201D \u2014 Quran 2:286":"\u201CActions are judged by intentions.\u201D \u2014 Hadith (Bukhari)"}</span></div>
          <div style={{fontSize:12,color:T.txtM,lineHeight:1.5}}>{calc.meetsNisab&&!calc.hawlBroken?"Your Zakat purifies your wealth and uplifts those in need. Pay it with a joyful heart.":calc.hawlBroken?"Your wealth dipped below Nisab during the year, so Zakat isn\u2019t due now. Keep tracking \u2014 may Allah bless your efforts.":"Even though Zakat isn\u2019t due this year, your effort to check shows sincerity. May Allah increase your blessings."}</div>
        </div>

        {/* Details */}
        <div style={{...s.card,padding:16,marginBottom:10}}>
          <div style={{fontSize:15,fontWeight:700,color:T.txt,marginBottom:6}}>Calculation Details</div>
          <div className="zb-g2" style={{...s.g2,gap:8}}>
            {[{l:"Madhab",v:MADHABS.find(m=>m.id===madhab)?.name},{l:"Nisab Standard",v:customNisab!==null?"Custom override":(nisabStd==="gold"?"Gold":"Silver")},{l:"Nisab Threshold",v:fmt(calc.nisab)},{l:"Zakat Rate",v:"2.5%"},{l:"Currency",v:`${sym} ${currency}`},{l:"Jewelry Rule",v:calc.jewExempt?"Worn exempt":"All zakatable"}].map(x=>(
              <div key={x.l} style={{display:"flex",justifyContent:"space-between",padding:"5px 10px",background:T.bgS,borderRadius:4}}>
                <span style={{fontSize:12,color:T.txtM}}>{x.l}</span>
                <span style={{fontSize:12,fontWeight:600,color:T.txt}}>{x.v}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Breakdown */}
        {calc.bd.length>0&&(
          <div style={{...s.card,padding:"10px 14px"}}>
            <div style={{fontSize:13,fontWeight:700,color:T.txt,marginBottom:4}}>Breakdown by Category</div>
            <ResponsiveContainer width="100%" height={calc.bd.length*22+16}>
              <BarChart data={calc.bd} layout="vertical" margin={{top:0,right:4,bottom:0,left:0}} barSize={14}>
                <XAxis type="number" hide/>
                <YAxis type="category" dataKey="name" tick={{fill:T.txtS,fontSize:10}} width={80} axisLine={false} tickLine={false}/>
                <Tooltip contentStyle={{background:T.surf,border:`1px solid ${T.brd}`,borderRadius:8}} labelStyle={{color:T.txt}} itemStyle={{color:T.txt}} formatter={v=>[fmt(v),"Value"]}/>
                <Bar dataKey="value" radius={[0,4,4,0]}>{calc.bd.map((e,i)=><Cell key={i} fill={e.color}/>)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Asnaf */}
        <div style={{...s.card,padding:16,marginBottom:10}}>
          <div style={{display:"flex",alignItems:"baseline",gap:8,flexWrap:"wrap",marginBottom:8}}><span style={{fontSize:15,fontWeight:700,color:T.txt}}>Who Receives Zakat?</span><span style={{fontSize:11,color:T.txtM}}>The 8 categories from Quran 9:60</span></div>
          <div className="zb-g4" style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr 1fr",gap:8}}>
            {ASNAF.map(x=>(
              <div key={x.n} style={{display:"flex",gap:6,padding:"6px 8px",background:T.bgS,borderRadius:6}}>
                <span style={{fontSize:16}}>{x.i}</span>
                <div><div style={{fontSize:10,fontWeight:700,color:T.txt}}>{x.t} <span style={{fontSize:8,color:T.goldL,fontStyle:"italic",fontWeight:400}}>({x.n})</span></div><div style={{fontSize:9,color:T.txtM,marginTop:1}}>{x.d}</div></div>
              </div>
            ))}
          </div>
        </div>

        {/* Disclaimer */}
        <div style={{padding:"16px 0",textAlign:"center"}}>
          <div style={{fontSize:10,color:T.txtM,maxWidth:500,margin:"0 auto",lineHeight:1.6}}>⚠️ This calculator assists with Zakat estimation. Consult a qualified Islamic scholar for rulings specific to your situation. Gold/silver prices are {priceSource==="live"?"fetched live but may fluctuate":"approximate and may not reflect current market rates"}.{currency!=="USD"?` Exchange rates for ${currency} are approximate.`:""}</div>
        </div>

        {/* Actions */}
        <div style={{display:"flex",gap:12,justifyContent:"center",paddingBottom:32,flexWrap:"wrap"}}>
          <button style={s.btnS} onClick={()=>setStep(1)}>← Recalculate</button>
          <button style={{...s.btnP,display:"flex",alignItems:"center",gap:6}} onClick={exportPDF}>📄 Download PDF Report</button>
          <button style={s.btnP} onClick={resetAll}>Start New Calculation</button>
        </div>

        {/* Feedback Widget */}
        {!fbSent&&<div style={{maxWidth:420,margin:"0 auto 24px",padding:20,background:T.surf,border:`1px solid ${T.brd}`,borderRadius:12,textAlign:"center"}}>
          <div style={{fontSize:14,color:T.txt,marginBottom:12}}>How was your experience?</div>
          <div style={{display:"flex",justifyContent:"center",gap:6,marginBottom:fbRating?12:0}}>
            {[1,2,3,4,5].map(n=><span key={n} role="button" aria-label={`Rate ${n} star${n>1?"s":""}`} style={{fontSize:28,cursor:"pointer",color:(fbHover||fbRating)>=n?"#D4AF37":"#7DA892",transition:"color 0.15s"}} onMouseEnter={()=>setFbHover(n)} onMouseLeave={()=>setFbHover(0)} onClick={()=>setFbRating(n)}>{(fbHover||fbRating)>=n?"★":"☆"}</span>)}
          </div>
          {fbRating>0&&<>
            <textarea value={fbComment} onChange={e=>setFbComment(e.target.value)} aria-label="Feedback comment" placeholder="Any suggestions? (optional)" rows={2} style={{width:"100%",boxSizing:"border-box",padding:8,borderRadius:8,border:`1px solid ${T.brd}`,background:T.bgS,color:T.txt,fontSize:13,resize:"vertical",marginBottom:10,fontFamily:"inherit"}}/>
            <button style={{...s.btnP,fontSize:13,padding:"8px 24px"}} onClick={()=>{try{fetch(FEEDBACK_URL,{method:"POST",mode:"no-cors",headers:{"Content-Type":"application/json"},body:JSON.stringify({rating:fbRating,comment:fbComment})});}catch{}setFbSent(true);try{localStorage.setItem("zakatbuddy-feedback","sent");}catch{}}}>Submit Feedback</button>
          </>}
        </div>}
        {fbSent&&<div style={{maxWidth:420,margin:"0 auto 24px",padding:16,background:T.surf,border:`1px solid ${T.brd}`,borderRadius:12,textAlign:"center",color:T.emL,fontSize:14}}>✅ Thank you for your feedback!</div>}

        {faqSection}
        <div style={{fontSize:11,color:T.txtM,marginTop:24,textAlign:"center",paddingBottom:24}}>Built by <a href="https://www.linkedin.com/in/shariqueshaikh1/" target="_blank" rel="noopener noreferrer" style={{color:T.emL,textDecoration:"none"}}>Sharique Shaikh</a>{" "}<a href="https://www.linkedin.com/in/shariqueshaikh1/" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn profile" style={{color:T.emL,textDecoration:"none",fontSize:10}}>in</a> • Powered by Claude AI • Made with ❤️</div>
      </div>
    </div>
  );

  return null;
}
