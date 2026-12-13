import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';

export function mockAppsScript(source){
  const tabs=new Map();
  const properties={SYNC_SHARED_SECRET:'fixture-sheets-secret',TEST_SPREADSHEET_ID:'isolated-fixture'};
  let locked=false;
  function addTab(name){
    assert(!tabs.has(name));
    const cells=[];
    const sheet={
      cells,
      getLastRow:()=>cells.length,
      getMaxRows:()=>1000,
      getMaxColumns:()=>26,
      setFrozenRows(){},
      getRange(firstRow,firstCol,height,width){
        const values=()=>Array.from({length:height},(_,y)=>
          Array.from({length:width},(_,x)=>cells[firstRow+y-1]?.[firstCol+x-1]??''));
        return {
          getValues:values,
          getDisplayValues:()=>values().map(row=>row.map(String)),
          setNumberFormat(){},
          clearContent(){this.setValues(values().map(row=>row.map(()=>'')));},
          setValues(rows){
            assert(locked,'Sheet writes must hold the script lock');
            assert.equal(rows.length,height);
            rows.forEach((row,y)=>{
              assert.equal(row.length,width);
              const target=cells[firstRow+y-1]??=[];
              row.forEach((cell,x)=>target[firstCol+x-1]=cell);
            });
          },
          createTextFinder(text){
            return {matchEntireCell(value){assert(value);return this;},matchCase(value){assert(value);return this;},
              findNext:()=>values().some(row=>String(row[0])===text)?{}:null};
          }
        };
      },
      getDataRange(){return this.getRange(1,1,Math.max(1,cells.length),12);}
    };
    tabs.set(name,sheet);
    return sheet;
  }
  const sandbox={
    PropertiesService:{getScriptProperties:()=>({getProperty:key=>properties[key]})},
    ContentService:{MimeType:{JSON:'application/json'},createTextOutput:body=>({setMimeType:()=>body})},
    LockService:{getScriptLock:()=>({
      waitLock(){assert(!locked);locked=true;},
      releaseLock(){assert(locked);locked=false;}
    })},
    SpreadsheetApp:{
      openById(id){
        assert.equal(id,'isolated-fixture');
        return {getSheetByName:name=>tabs.get(name),insertSheet:addTab};
      },
      flush(){}
    },
    console:{error(){}}
  };
  runInNewContext(source,sandbox);
  return {tabs,properties,initialize:()=>sandbox.initializeTestSheets(),get:()=>JSON.parse(sandbox.doGet()),
    post:body=>JSON.parse(sandbox.doPost({postData:{contents:JSON.stringify(body)}}))};
}
