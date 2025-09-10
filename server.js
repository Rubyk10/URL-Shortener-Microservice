require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const dns = require('dns');
const mongoose = require('mongoose');
const cors = require('cors');
const {URL} = require('url');

const Url = require('./models/Url');
const Counter = require('./models/Counter');

const app = express();

app.use(cors());
app.use(bodyParser.urlencoded({extended: false}));
app.use(bodyParser.json());

//Conectar a Mongo
const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/urlshortener';
mongoose.connect(mongoUri, {useNewUrlParser: true, useUnifiedTopology: true})
    .then(() => console.log('MongoDB conectado'))
    .catch(err => console.error('Error Conexión MongoDB:', err));

//Página principal
app.get('/', (req,res) => {
    res.send('API URL Shortener - POST a /api/shorturl con form field "url"');
});

//Función para conseguir la siguiente secuencia
async function getNextSequence(name) {
    const updated = await Counter.findOneAndUpdate(
        {_id: name},
        { $inc: { seq: 1}},
        {new: true, upsert: true}
    );
    return updated.seq;
}

//POST /api/shorturl

app.post('/api/shorturl',async(req,res) => {
    const originalUrl = req.body.url || req.body.original_url || req.body.input;

    if(!originalUrl) {
        return res.json({error: 'invalid url'});
    }

    //Validación básica de formato: debe empezar por http:// o https://
    const urlRegex = /^(https?:\/\/)/i;
    if (!urlRegex.test(originalUrl)){
        return res.json({error:'invalid url'});
    }

    //Extraer hostname
    let hostname;
    try {
        const parsed = new URL(originalUrl);
        hostname = parsed.hostname;
    } catch (err) {
        return res.json({error: 'Invalid url'});
    }

    //Validar que el host existe
    dns.lookup(hostname, async(err) => {
        if(err){
            return res.json({error:'invalid url'});
        }
        try{
            //comprobar si existe en la BBDD
            const found = await Url.findOne({original_url: originalUrl}).exec();
            if(found){
                return res.json({original_url: found.original_url,short_url: found.short_url});
            }

            //Conseguir siguiente short_url
            const next = await getNextSequence('url_count');

            //Guardar
            const urlDoc = new Url({original_url: originalUrl, short_url: next});
            await urlDoc.save();

            return res.json({original_url: urlDoc.original_url, short_url: urlDoc.short_url});
        } catch (e){
            console.error('Error saving URL:', e);
            return res.status(500).json({error: 'server error'});
        }
    });
});

//GET /api/shorturl/:short_url
app.get('/api/shorturl/:short', async(req,res)=>{
    const short = parseInt(req.params.short);
    if (Number.isNaN(short)) return res.json({error: 'Wrong Format'});
    try{
        const doc = await Url.findOne({short_url: short}).exec();
        if(!doc) return res.json({error: 'No short URL found for the given input'});
        //Redirige a la URL original
        return res.redirect(doc.original_url);
    } catch (e) {
        console.error(e);
        return res.status(500).json({error: 'server error'});
    }
});

//Puerto

const port = process.env.PORT || 3000;
app.listen(port, () => {
    console.log(`Servidor escuchando en puerto ${port}`);
});