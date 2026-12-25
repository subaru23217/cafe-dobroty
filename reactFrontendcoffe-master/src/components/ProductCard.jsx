import React from "react";
import {assetUrl} from "../api/products";
export default function ProductCard({product,onAdd,onCompare}) {
 const variant=product.variants?.[0];
 return <article className="card"><div className="photo">{product.image&&<img src={assetUrl(product.image)} alt={product.name}/>}</div><p className="country">{product.country} · {product.roast}</p><h3>{product.name}</h3><p>{product.description}</p><div className="rating">★★★★★ <small>{product.rating??"—"}</small></div><strong>{variant?.price??product.price} ₽</strong><button className="add" onClick={()=>onAdd({...product,selectedVariant:variant,quantity:1})}>В набор</button><button className="add secondary" onClick={()=>onCompare(product)}>Сравнить</button></article>;
}
