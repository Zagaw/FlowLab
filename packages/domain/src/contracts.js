/**
 * @typedef {{id:string,type:'start'|'task'|'decision'|'end',label:string,position:{x:number,y:number},config:object}} WorkflowNode
 * @typedef {{id:string,source:string,target:string,label:string,routing:object}} WorkflowEdge
 * @typedef {{formatVersion:1,name:string,description:string,roles:Array<{id:string,name:string}>,inputFields:object[],nodes:WorkflowNode[],edges:WorkflowEdge[]}} WorkflowDefinition
 * @typedef {{name:string,description:string,inputs:Record<string,string|number|boolean|null>,taskOutcomes:Record<string,string[]>,expectation?:object|null}} ScenarioDefinition
 * @typedef {{mode:'strict'|'diagnostic',maxSteps:number}} RunOptions
 * @typedef {{code:string,severity:'error'|'warning',message:string,nodeId:string|null,edgeId:string|null,path:string,diagnosticRunnable:boolean,suggestion:string}} ValidationIssue
 * @typedef {{issues:ValidationIssue[],errorCount:number,warningCount:number,canRunStrict:boolean,canRunDiagnostic:boolean}} ValidationReport
 * @typedef {{stepIndex:number,nodeId:string,nodeType:string,nodeLabel:string,visitIndex:number,selectedOutcome:string|null,evaluatedRules:object[],selectedEdgeId:string|null,nextNodeId:string|null,elapsedMinutesBefore:number,elapsedMinutesAfter:number,eventStatus:'transitioned'|'completed'|'stopped',message:string,error:object|null}} SimulationEvent
 * @typedef {{status:'completed'|'stopped',businessOutcome:string|null,termination:object|null,events:SimulationEvent[],metrics:object,warnings:object[],expectationResult:'passed'|'failed'|'not_asserted',engineVersion:string,validationReport:ValidationReport}} SimulationResult
 */
export {};
