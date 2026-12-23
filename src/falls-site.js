// Shared by the stream, audio sources, landscape worker and waterfall.
import {mainRoute} from './route.js'
export const FALL=4114, IMPACT=8.61
// The waterfall is the main route's; a map keeps no clearing for it.
export function cascadeClearing(d,l,pad=0){
  return mainRoute&&l>7.23&&l<21.8+pad&&d>FALL-8.5-pad&&d<FALL+10.1+pad
}
