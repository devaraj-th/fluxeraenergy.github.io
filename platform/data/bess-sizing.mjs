export function sizeBess(inputs){
 const {mw,hours,soc,efficiency,retention,margin,batteryPerKwh,pcsPerKw,bopLakh}=inputs;
 const valid=[[mw,.001,10000],[hours,.1,24],[soc,10,100],[efficiency,50,100],[retention,50,100],[margin,0,100],[batteryPerKwh,0,1000000],[pcsPerKw,0,1000000],[bopLakh,0,10000000]].every(([v,min,max])=>Number.isFinite(v)&&v>=min&&v<=max);
 if(!valid)throw Error('Enter values within the stated ranges.');
 const acMwh=mw*hours,dcMwh=acMwh/(soc/100*efficiency/100*retention/100)*(1+margin/100);
 const battery=dcMwh*1000*batteryPerKwh,pcs=mw*1000*pcsPerKw,bop=bopLakh*100000,total=battery+pcs+bop;
 return {acMwh,dcMwh,battery,pcs,bop,total,perDeliveredKwh:total/(acMwh*1000)};
}
