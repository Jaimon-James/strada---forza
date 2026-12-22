// Verona Strale 82: Strada's original car for slot 2.
// Strada specified it in its own units (km/h at redline per gear, per-kg
// inertia, downforce in g per (m/s)², a body frequency scale). Those values
// are converted to SI here and derive back to exactly the original numbers;
// the conversions are listed in `estimated`.
import {WATTS_PER_HP,liftAreaFor,overallRatios,springRatesFor} from './derive.js'

const mass=1150,front=.484,redline=7440,radius=.334

export default {
  id:'verona-strale-82',slot:2,source:'strada',
  displayName:'Strale 82',make:'Verona',year:1982,description:'Turbocharged V6',
  paint:3,raceNumber:'82',cockpit:2,
  model:{packet:2,shell:2,hubOffset:.823,frontAxle:-1.177,rearAxle:1.313,
    // Four chrome tailpipes, two each side.
    exhaust:[[-.577,.195,2.185,.055],[-.459,.195,2.19,.055],[.459,.195,2.19,.055],[.577,.195,2.185,.055]]},
  dimensions:{wheelbase:2.49,nose:2.215,tail:2.208,width:.955*2},
  mass:{kg:mass,frontShare:front,cgHeight:.528,yawInertia:1.47*mass},
  engine:{
    type:'strada',power:362*WATTS_PER_HP,redline,torqueScale:.941,responseTime:.235,
    cylinders:6,layout:'V',aspiration:'turbo'
  },
  drivetrain:{
    // Overall ratios (engine to wheel); Verona gearboxes have no separate final drive.
    gearRatios:overallRatios(redline,radius,[82,133,191,243,292]),finalDrive:1,
    frontTorqueShare:0,upshiftTime:.243
  },
  tyres:{
    front:{radius:.322},rear:{radius},
    grip:.98,corneringStiffness:10.1,aquaplaningSpeed:34/3.6
  },
  suspension:{
    // Equal front and rear frequencies; no anti-roll bars gives the neutral
    // roll balance (each axle carries its own share of the weight).
    springRate:springRatesFor(.873,mass,front),antiRollBar:{front:0,rear:0},bodyDamping:1
  },
  brakes:{
    frontBias:.646,
    heatCapacity:{front:3220,rear:2900},
    cooling:{skin:.132,link:172,duct:.81,area:.061},
    fade:{soft:395,hot:623,loss:.533}
  },
  aero:{liftArea:liftAreaFor(.000089,mass)},
  steering:{maxAngle:.524},
  performance:{topSpeed:278/3.6},
  audio:{
    character:2,lag:4.71,turbo:1.17,
    spacing:[.75,1.25,.75,1.25,.75,1.25],
    gain:[1.177,.884,.953,1.054,1.039,.783],
    mountArm:[1.102,.362,-.973,.943,-.416,-1.191],
    runner:[-.193,.294,.166,-.235,.065,.247],
    teeth:[13,18,23,28,32]
  },
  estimated:[
    'mass.yawInertia','drivetrain.gearRatios','drivetrain.finalDrive',
    'suspension.springRate','suspension.antiRollBar','aero.liftArea'
  ],
  reference:{}
}
