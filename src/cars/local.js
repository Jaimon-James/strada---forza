// Dev only. Loads private car specs written by tools/forza-to-strada.mjs from
// local-assets/cars/ (ignored by git, never built) and puts each into its
// slot. Add ?verona to the page address to drive the original cars instead.
export async function loadLocalCars(apply){
  if(new URLSearchParams(location.search).has('verona'))return []
  let index
  try{
    const response=await fetch('/local-assets/cars/index.json',{cache:'no-store'})
    if(!response.ok)return []
    index=await response.json()
  }catch{
    return []
  }
  const loaded=[]
  for(const entry of index.cars??[]){
    try{
      const response=await fetch(`/local-assets/cars/${entry.id}/spec.json`,{cache:'no-store'})
      if(!response.ok)throw new Error('HTTP '+response.status)
      apply(await response.json())
      loaded.push(entry.id)
    }catch(error){
      console.warn(`Local car ${entry.id} was not loaded: ${error.message}`)
    }
  }
  if(loaded.length)console.info('Local cars loaded: '+loaded.join(', ')+'. Add ?verona to the address for the original cars.')
  return loaded
}
