// Verona Falco R: Strada's original car for slot 1.
// Strada specified it in its own units (km/h at redline per gear, per-kg
// inertia, downforce in g per (m/s)², a body frequency scale). Those values
// are converted to SI here and derive back to exactly the original numbers;
// the conversions are listed in `estimated`.
import {WATTS_PER_HP,liftAreaFor,overallRatios,springRatesFor} from './derive.js'

const mass=1430,front=.438,redline=8850,radius=.364

export default {
  id:'verona-falco-r',slot:1,source:'strada',
  displayName:'Falco R',make:'Verona',year:2026,description:'Naturally aspirated V10',
  paint:1,raceNumber:'68',cockpit:1,
  model:{packet:1,shell:1,hubOffset:.885,frontAxle:-1.317,rearAxle:1.453,
    // The two high-mounted titanium outlets.
    exhaust:[[-.484,.474,2.366,.067],[.484,.474,2.366,.067]]},
  dimensions:{wheelbase:2.77,nose:2.305,tail:2.36,width:1.04*2},
  mass:{kg:mass,frontShare:front,cgHeight:.412,yawInertia:1.624*mass},
  engine:{
    type:'strada',power:702*WATTS_PER_HP,redline,torqueScale:.969,responseTime:.068,
    cylinders:10,layout:'V',aspiration:'natural',position:'mid'
  },
  drivetrain:{
    // Overall ratios (engine to wheel); Verona gearboxes have no separate final drive.
    gearRatios:overallRatios(redline,radius,[89,132,180,228,273,313,349]),finalDrive:1,
    frontTorqueShare:0,upshiftTime:.092
  },
  tyres:{
    front:{radius:.352},rear:{radius},
    grip:1.16,corneringStiffness:12.4,aquaplaningSpeed:30.5/3.6
  },
  suspension:{
    // Equal front and rear frequencies; no anti-roll bars gives the neutral
    // roll balance (each axle carries its own share of the weight).
    springRate:springRatesFor(1.115,mass,front),antiRollBar:{front:0,rear:0},bodyDamping:1
  },
  brakes:{
    frontBias:.615,
    heatCapacity:{front:5090,rear:4550},
    cooling:{skin:.167,link:316,duct:1.26,area:.091},
    fade:{soft:527,hot:799,loss:.43}
  },
  aero:{liftArea:liftAreaFor(.000196,mass)},
  steering:{maxAngle:.441},
  performance:{topSpeed:335/3.6},
  audio:{
    character:1,lag:16.5,turbo:0,
    spacing:[.75,1.25,.75,1.25,.75,1.25,.75,1.25,.75,1.25],
    gain:[1.108,.887,1.092,.968,1.087,.854,1.036,1.131,.912,.925],
    mountArm:[.874,.562,-.637,-.961,.186,.918,.371,-.527,-.876,.098],
    runner:[-.056,.032,.069,-.041,-.015,.057,-.083,.028,.017,-.022],
    teeth:[12,16,19,23,26,29,31]
  },
  estimated:[
    'mass.yawInertia','drivetrain.gearRatios','drivetrain.finalDrive',
    'suspension.springRate','suspension.antiRollBar','aero.liftArea'
  ],
  reference:{}
}
