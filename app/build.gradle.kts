import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// A chave fica em chave/ (fora do repositório). Sem ela, o APK sai com a chave de testes.
val arquivoChave = rootProject.file("chave/chave.properties")
val chave = Properties().apply {
    if (arquivoChave.exists()) arquivoChave.inputStream().use { load(it) }
}

android {
    namespace = "app.letrasvivas"
    compileSdk = 36

    defaultConfig {
        applicationId = "app.letrasvivas"
        minSdk = 24
        // 35: a partir do 36, o Android ignora a trava de tela horizontal em tablets.
        targetSdk = 35
        versionCode = 8
        versionName = "0.9.1"
    }

    signingConfigs {
        if (arquivoChave.exists()) {
            create("propria") {
                storeFile = rootProject.file("chave/${chave["arquivo"]}")
                storePassword = chave["senha"] as String
                keyAlias = chave["apelido"] as String
                keyPassword = chave["senha"] as String
            }
        }
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.findByName("propria") ?: signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}
