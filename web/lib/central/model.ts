import {z} from 'zod';
export const identifier=z.string().regex(/^[a-zA-Z0-9-]{1,80}$/);
const text=z.string().max(250).default('');
const score=z.union([z.literal(''),z.coerce.number().int().min(0).max(999)]).default('');
const player=z.object({name:text,no:z.string().max(10).regex(/^[0-9]*$/).default(''),unsport1:z.boolean().default(false),unsport2:z.boolean().default(false),inState:z.string().optional(),inGame:z.boolean().optional(),isStarter:z.boolean().optional(),fouls:z.array(z.string().max(5)).max(10).optional()});
const side=z.object({name:text,timeout:z.boolean().default(false),timeouts:z.record(z.string(),z.boolean()).optional(),fouls:z.number().int().min(0).max(99),foulsByQuarter:z.record(z.string(),z.number()).optional(),
 players:z.array(player).max(15),specialFouls:z.array(z.object({start:z.number().int().min(1).max(99),end:z.number().int().min(2).max(100),
 player:z.number().int().min(0).max(15),slot:z.number().int().min(1).max(2),kind:z.enum(['U','D']).default('U')})).max(20).default([]),coach:z.object({name:text,fouls:z.array(z.string().max(5)).optional()}).optional()});
const basket=z.object({scored:z.boolean(),no:z.string().max(10).regex(/^[0-9]*$/).default(''),type:z.enum(['slash','dot','circle','three']).default('slash')});
export const sheetSchema=z.object({
 isFinished:z.boolean().default(false),hasFifthPlayer:z.boolean().default(false),sport:z.string().max(50).optional(),
 rosterCountA:z.number().int().optional(),rosterCountB:z.number().int().optional(),
 quarterScores:z.record(z.string(),z.union([z.string(),z.number()])).optional(),
 quarterEndScores:z.record(z.string(),z.any()).optional(),
 tournament:text,date:text,time:text,court:text,division:text,matchNo:text,
 ref1:text,ref2:text,ref3:text.optional(),scorer:text,timer:text,shotClock:text,
 teamA:side,teamB:side,runningScore:z.record(z.string().regex(/^(?:[1-9]|[1-9][0-9]|1[0-3][0-8])$/),z.object({a:basket,b:basket})).default({}),
 regScoreA:score,regScoreB:score,otScoreA:score,otScoreB:score,
 protest:z.object({requested:z.boolean().default(false),team:text,playerSignature:text}).default({requested:false,team:'',playerSignature:''})
});
export const submissionSchema=z.object({tour:identifier,div:identifier,match:identifier,expectedVersion:z.number().int().min(0),
 requestId:z.string().uuid(),finalize:z.boolean(),data:sheetSchema});
export function finalTotals(data:z.infer<typeof sheetSchema>){
 const ot=data.otScoreA!==''||data.otScoreB!=='';
 const a=ot?data.otScoreA:data.regScoreA,b=ot?data.otScoreB:data.regScoreB;
 if(a===''||b===''||a===b)throw Error('Nhập đủ điểm hai đội và phân định thắng thua trước khi chốt.');
 return [a,b];
}
export const sheetKey=(tour:string,div:string,match:string)=>[tour,div,match].join('/');
export const normalizeEmail=(s:string)=>s.trim().toLowerCase();
export function assigned(rows:any[],div:string,match:string){return rows.some(r=>r.div===div&&r.match===match)}
export class HttpError extends Error{status:number;constructor(message:string,status=400){super(message);this.status=status}}

export const liveSchema=z.object({
 sport:z.string().max(50).optional(),
 currentQuarter:z.number().int().min(1).max(10).optional(),
 quarterScores:z.record(z.string(),z.any()).optional(),
 quarterEndScores:z.record(z.string(),z.any()).optional(),
 quarterFoulsA:z.record(z.string(),z.any()).optional(),
 quarterFoulsB:z.record(z.string(),z.any()).optional(),
 timeoutsUsedA:z.record(z.string(),z.any()).optional(),
 timeoutsUsedB:z.record(z.string(),z.any()).optional(),
 timeoutSlotsA:z.record(z.string(),z.any()).optional(),
 timeoutSlotsB:z.record(z.string(),z.any()).optional(),
 scoreA:z.number().int().min(0).max(999),scoreB:z.number().int().min(0).max(999),
 foulsA:z.number().int().min(0).max(99),foulsB:z.number().int().min(0).max(99),
 secondsLeft:z.number().min(0).max(86400),shotClockSec:z.number().min(0).max(60),
 totalSeconds:z.number().min(0).max(86400).optional(),
 timeoutsA:z.number().int().min(0).max(10).optional(),timeoutsB:z.number().int().min(0).max(10).optional(),
 teamAName:text,teamBName:text,divisionName:text,matchInfo:text,
 timerRunning:z.boolean().default(false),shotClockRunning:z.boolean().default(false),shotClockBlank:z.boolean().default(false),
 isOT:z.boolean().default(false),otBaseScoreA:z.number().min(0).max(999).nullable().optional(),otBaseScoreB:z.number().min(0).max(999).nullable().optional(),
 otTargetScoreA:z.number().min(0).max(999).optional(),otTargetScoreB:z.number().min(0).max(999).optional(),
 possession:z.enum(['a','b']).default('a'),timeoutCountdown:z.number().min(0).max(120).default(0),timeoutTeam:text,
 matchFinished:z.boolean().default(false),winner:z.string().max(250).default(''),winReason:text,
 baskets:z.array(z.object({
  id:z.string().uuid(),
  team:z.enum(['a','b','A','B']),
  start:z.number().int().min(1).max(999),
  end:z.number().int().min(1).max(999),
  quarter:z.union([z.number().int().min(1).max(10),z.string()]).optional()
 })).max(2000).default([]),
 tournamentId:z.string().optional(),
 divId:z.string().optional(),
 matchId:z.string().optional(),
 timestamp:z.number().optional()
});
