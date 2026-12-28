import { expect, it } from "vitest"
import { relativeHomes } from "@/public/recorder/relationships.js"

function familyTree() {
  const homes = [1,2,3,4,5,6].map(id => ({id, code:"GH-0"+id, ancestry:1}))
  const person = (id:string, family:number, parents:string[]=[], participation="independent", deceased_on="") =>
    ({id,name:id,family,parents:new Set(parents),partners:new Set<string>(),children:new Set<string>(),participation,deceased_on})
  const people = [
    person("Tenjen",1,["Sinen"]), person("Karchhomo",1,["Pema"],"shared"),
    person("Sinen",1,["Ancestor"],"shared","1999-01-01"),
    person("Ancestor",1,[],"shared","1980-01-01"),
    person("Kami",2,["Ancestor"]), person("Buddi",2,["Kami"],"shared"),
    person("Pema",3,["Ancestor"]), person("Dawa",3,["Pema"],"shared"),
    person("Sagar",4,["Pema"]), person("Nima",5,["Pema"],"exempt"),
    person("Unrelated",6),
  ]
  const nodes = new Map(people.map(p=>[p.id,p]))
  for (const p of people) for (const parent of p.parents) nodes.get(parent)?.children.add(p.id)
  nodes.get("Tenjen")!.partners.add("Karchhomo")
  nodes.get("Karchhomo")!.partners.add("Tenjen")
  return {homes,nodes}
}

it("groups a shared contribution once and keeps a separate child and exempt family visible",()=>{
  const {homes,nodes}=familyTree()
  const rows=relativeHomes(nodes,homes,"Tenjen")
  expect(rows.map(r=>r.home.id)).toEqual([1,2,3,4,5])
  expect(rows.filter(r=>r.independent)).toHaveLength(4)
  expect(rows[0].links).toHaveLength(4)
  expect(rows[2].links).toHaveLength(2)
  expect(rows[3].links[0].route.map((p:{id:string})=>p.id)).toEqual(["Tenjen","Sinen","Ancestor","Pema","Sagar"])
  expect(rows[4].independent).toBe(false)
})

it("shows the shortest recorded route once, even with repeated ancestors or a cycle",()=>{
  const {homes,nodes}=familyTree()
  nodes.get("Sinen")!.parents.add("Tenjen")
  nodes.get("Tenjen")!.children.add("Sinen")
  nodes.get("Tenjen")!.parents.add("Pema")
  nodes.get("Pema")!.children.add("Tenjen")
  const rows=relativeHomes(nodes,homes,"Tenjen")
  expect(rows[2].links).toHaveLength(2)
  expect(rows[3].links[0].route.map((p:{id:string})=>p.id)).toEqual(["Tenjen","Pema","Sagar"])
  expect(relativeHomes(nodes,homes,"unknown")).toEqual([])
})
