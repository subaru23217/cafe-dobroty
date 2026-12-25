const API_BASE = "https://wl-it.ru/api";
export async function fetchProducts({preferences={},page=1,limit=12,sort="popular",query=""}={}) {
 const params = new URLSearchParams({page:String(page),limit:String(limit),sort,in_stock:"true"});
 Object.entries(preferences).forEach(([key,value])=>{if(value!==undefined&&value!==null&&value!=="")params.set(key,String(value));});
 if(query)params.set("q",query);
 const response=await fetch(API_BASE+"/products?"+params);
 if(!response.ok)throw new Error("Не удалось загрузить каталог кофе");
 return response.json();
}
export const assetUrl=path=>path?(path.startsWith("http")?path:"https://wl-it.ru"+path):"";
