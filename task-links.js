// Two explicitly separate sources: recorded environment traffic and an
// illustrative route fallback. Controlled replay frames carry exact transfer
// events with task IDs, so the real mode never infers a route from aggregate
// counters.
(function () {
  let mode='record';
  const routes=[
    {id:'T1',start:0,nodes:['auv_0','usv_0','uav_0','leo_0','shore_0'],types:['auv_usv','usv_uav','uav_leo','leo_shore']},
    {id:'T2',start:8,nodes:['auv_2','usv_1','uav_1','shore_0'],types:['auv_usv','usv_uav','uav_shore']},
    {id:'T3',start:15,nodes:['auv_4','usv_2','shore_0'],types:['auv_usv','usv_shore']}
  ];
  const key=link=>link.src+'|'+link.dst+'|'+link.type;
  function recordedActive(frame,link){
    if (Array.isArray(frame.transfers)) {
      return frame.transfers.some(event => event.src===link.src && event.dst===link.dst && event.type===link.type);
    }
    const action=frame.actions?.[link.src];
    if(!action||action.target!==link.dst||action.link!==link.type||link.src===link.dst)return false;
    const roles=link.type.split('_'),count=frame.transitions?.[roles[0]+'_to_'+roles[1]+'_tasks'];
    return typeof count==='number'?count>0:true;
  }
  function getTransfers(frame,seconds=frame.t){
    if(mode==='record') {
      if (Array.isArray(frame.transfers)) {
        return frame.transfers.map(event => {
          const link=(frame.links||[]).find(candidate => key(candidate)===`${event.src}|${event.dst}|${event.type}`);
          return link ? {link,taskId:event.taskId ?? null,progress:Math.max(0,Math.min(1,seconds-frame.t))} : null;
        }).filter(Boolean);
      }
      return (frame.links||[]).filter(link=>recordedActive(frame,link)).map(link=>({link,taskId:null,progress:null}));
    }
    const time=((seconds-1)%24+24)%24;
    // Demo templates adapt to available devices; recorded transfers stay exact.
    const roles = {};
    for (const node of frame.nodes || []) (roles[node.role] ||= []).push(node.id);
    for (const template of routes) {
      const route = {...template, nodes: template.nodes.map(id => {
        const [role, index] = id.split('_');
        const ids = roles[role] || [];
        return ids.length ? ids[Number(index) % ids.length] : id;
      })};
      const elapsed=time-route.start;
      if(elapsed<0||elapsed>=route.types.length*2)continue;
      const hop=Math.floor(elapsed/2);
      const link=(frame.links||[]).find(link=>link.src===route.nodes[hop]&&link.dst===route.nodes[hop+1]&&link.type===route.types[hop]);
      return link?[{link,taskId:route.id,progress:(elapsed-hop*2)/2}]:[];
    }
    return [];
  }
  function isActive(frame,link,seconds=frame.t){
    return mode==='record'?recordedActive(frame,link):getTransfers(frame,seconds).some(event=>key(event.link)===key(link));
  }
  function describe(frame,seconds=frame.t){
    if(mode==='record'){
      const events=getTransfers(frame,seconds);
      if(events.length) {
        const ids=events.map(event=>event.taskId).filter(id=>id!==null);
        const suffix=ids.length?' · Tasks '+ids.join(', '):'';
        return events.map(event=>`${event.link.src.replace('_',' ').toUpperCase()} → ${event.link.dst.replace('_',' ').toUpperCase()}`).join('; ')+suffix;
      }
      return 'Waiting for the next recorded transfer';
    }
    const event=getTransfers(frame,seconds)[0];
    return event?'Demo task '+event.taskId+': '+event.link.src.replace('_',' ').toUpperCase()+' → '+event.link.dst.replace('_',' ').toUpperCase():'Illustrative routes · Waiting for the next task';
  }
  window.FAR_PAC_TASK_LINKS={isActive,getTransfers,describe,getMode:()=>mode,setMode(value){mode=value==='record'?'record':'demo';return mode;}};
})();
