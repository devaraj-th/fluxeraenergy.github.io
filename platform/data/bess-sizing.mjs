// Transparent preliminary energy & PCS rating screen, not an electrical or certified design.
// IEC 62933-3-1 planning scope and IEC 62933-2-1 performance boundaries; no clause compliance is claimed.
export const SIZING_EDITION='2026-12-26.2';
export function sizeBess(inputs){
 const {mw,hours,soc,efficiency,retention,margin,batteryPerKwh,pcsPerKw,bopLakh}=inputs;
 // Defaults preserve the documented simple mode; advanced losses must be supplied explicitly.
 const auxMw=inputs.auxMw??0,siteRetention=inputs.siteRetention??100,pcsDerate=inputs.pcsDerate??100,downstreamEfficiency=inputs.downstreamEfficiency??100;
 const blockMwh=inputs.blockMwh??null,pcsUnitMw=inputs.pcsUnitMw??null;
 const valid=[[mw,.001,10000],[hours,.1,24],[soc,10,100],[efficiency,50,100],[retention,50,100],[margin,0,100],[batteryPerKwh,0,1000000],[pcsPerKw,0,1000000],[bopLakh,0,10000000],[auxMw,0,10000],[siteRetention,10,100],[pcsDerate,10,100],[downstreamEfficiency,50,100]].every(([v,min,max])=>Number.isFinite(v)&&v>=min&&v<=max);
 if(!valid||[blockMwh,pcsUnitMw].some(v=>v!==null&&(!Number.isFinite(v)||v<=0||v>1e6)))throw Error('Enter values within the stated ranges; optional module ratings must be positive or blank.');
 // AC target net of explicitly separately metered discharge auxiliaries. Discharge efficiency includes path losses, not the added auxiliary demand.
 const acMwh=mw*hours,auxMwh=auxMw*hours,grossAcMwh=acMwh+auxMwh;
 const dcMwh=grossAcMwh/(soc/100*efficiency/100*retention/100*siteRetention/100)*(1+margin/100);
 // Downstream active-power delivery efficiency for sizing the PCS itself; separate from the energy balance.
 const pcsNameplateMw=(mw+auxMw)/(downstreamEfficiency/100*pcsDerate/100);
 const batteryBlocks=blockMwh===null?null:Math.ceil(dcMwh/blockMwh),pcsUnits=pcsUnitMw===null?null:Math.ceil(pcsNameplateMw/pcsUnitMw);
 const selectedDC=batteryBlocks===null?dcMwh:batteryBlocks*blockMwh,selectedPCS=pcsUnits===null?pcsNameplateMw:pcsUnits*pcsUnitMw;
 const battery=selectedDC*1000*batteryPerKwh,pcs=selectedPCS*1000*pcsPerKw,bop=bopLakh*100000,total=battery+pcs+bop;
 return {acMwh,dcMwh,auxMwh,grossAcMwh,pcsNameplateMw,batteryBlocks,pcsUnits,selectedDC,selectedPCS,battery,pcs,bop,total,perDeliveredKwh:total/(acMwh*1000)};
}
