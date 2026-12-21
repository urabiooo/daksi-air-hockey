'use strict';
// Exercise the optional unlimited test event explicitly. Regular play uses
// prices and a single free daily choice.
const Season=require('../../server/season-control');
const {BOXES,CATALOG}=require('../../server/store');
module.exports=async function startTestEvent(store){
 await Season.save(store,'fixture',{...Season.fresh(),freeCosmetics:true},CATALOG,BOXES);
};
