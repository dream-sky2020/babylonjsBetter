import type { UiPrefabMetadata } from '../metadata';
import { imageDefaults, imageFields } from '../visualFields';
export { UiImage as default } from '../../../ui-document/UiVisuals';

export const ui: UiPrefabMetadata = {
  type:'image', label:'图片', category:'基础', version:1, defaultSize:{width:160,height:160},
  fields:imageFields, createDefaultProps:() => ({ ...imageDefaults }),
  normalizeProps:raw => ({ ...imageDefaults, ...(raw && typeof raw === 'object' ? raw : {}) }),
  bindableFields:[
    {key:'src',label:'图片路径',propertyPath:'src',valueType:'string'},
    {key:'amount',label:'填充比例',propertyPath:'amount',valueType:'number'},
  ],
};
