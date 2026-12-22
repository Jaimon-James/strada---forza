// Dev game and private build only (src/cars/index.js). Loads private car specs written by tools/forza-to-strada.mjs from
// local-assets/cars/ (ignored by git, never built) and puts each into its
// slot. A car with its own body (art/coachwork_local.py) also registers that
// body in bodies[slot]. Add ?verona to the page address to drive the
// original cars instead.
export async function loadLocalCars(apply,bodies=[]){
  if(new URLSearchParams(location.search).has('verona'))return []
  let index
  try{
    const response=await fetch('/local-assets/cars/index.json',{cache:'no-store'})
    if(!response.ok)return []
    index=await response.json()
  }catch{
    return []
  }
  // Read every spec first, then fill the slots in order: a car past slot 2
  // adds a slot (applyCar), and one that fails leaves no gap.
  const found=[]
  for(const entry of index.cars??[]){
    try{
      const response=await fetch(`/local-assets/cars/${entry.id}/spec.json`,{cache:'no-store'})
      if(!response.ok)throw new Error('HTTP '+response.status)
      const car=await response.json()
      let body
      if(car.model?.body){
        // Without its sidecar the body cannot be placed, so the slot keeps
        // the Verona body and a spec that describes it.
        const url=`/local-assets/cars/${entry.id}/${car.model.body}`
        const sidecar=await fetch(url+'.json',{cache:'no-store'})
        if(!sidecar.ok)throw new Error(`body sidecar HTTP ${sidecar.status}; rebuild with art/coachwork_local.py`)
        body={url,info:await sidecar.json()}
      }
      found.push({entry,car,body})
    }catch(error){
      console.warn(`Local car ${entry.id} was not loaded: ${error.message}`)
    }
  }
  const loaded=[]
  for(const {entry,car,body} of found.sort((a,b)=>a.car.slot-b.car.slot)){
    try{
      const slot=apply(car)??car.slot
      if(body)bodies[slot]=body
      loaded.push(entry.id+(body?` (${body.info.design} body)`:''))
    }catch(error){
      console.warn(`Local car ${entry.id} was not loaded: ${error.message}`)
    }
  }
  if(loaded.length)console.info('Local cars loaded: '+loaded.join(', ')+'. Add ?verona to the address for the original cars.')
  return loaded
}
