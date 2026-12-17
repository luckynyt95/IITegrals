// IITegrals question verification engine (C++17, no dependencies).
//
// The live website generates questions in JavaScript (lib/questions.js) from
// 43 parametric template families. This CLI mirrors the core families and
// independently verifies, by tanh-sinh numerical integration, that each
// generated integral really equals its claimed integer answer. Use it to
// audit the generator offline:
//
//   g++ -O2 -std=c++17 -o question_engine question_engine.cpp
//   ./question_engine [seed] [count]
//
// Exit code 0 = every generated question verified.
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <random>
#include <string>
#include <vector>

static const double PI = acos(-1.0);
static long long fact(int n){ long long r=1; for(int i=2;i<=n;i++) r*=i; return r; }

// Tanh-sinh (double exponential) quadrature: handles endpoint
// singularities and infinite limits.
static double deIntegrate(const std::function<double(double)>& f,
                          double a, double b){
  const double h=0.04; double sum=0;
  const bool aInf=std::isinf(a), bInf=std::isinf(b);
  for(double t=-3.6;t<=3.6;t+=h){
    double sh=sinh(t), ch=cosh(t), x, dxdt;
    if(aInf&&bInf){ double u=(PI/2)*sh; x=u; dxdt=(PI/2)*ch; }
    else if(bInf){ double u=(PI/2)*sh; x=a+exp(u); dxdt=exp(u)*(PI/2)*ch; }
    else if(aInf){ double u=(PI/2)*sh; x=b-exp(-u); dxdt=exp(-u)*(PI/2)*ch; }
    else{
      double u=(PI/2)*sh, th=tanh(u);
      x=(b+a)/2+(b-a)/2*th;
      dxdt=(b-a)/2*(1-th*th)*(PI/2)*ch;
    }
    double y=f(x);
    if(std::isfinite(y)) sum+=y*dxdt;
  }
  return sum*h;
}

struct Question{
  std::string family, text;
  long long answer;
  double numeric;
};

int main(int argc,char** argv){
  unsigned seed = argc>1 ? (unsigned)atoi(argv[1]) : 42;
  int count     = argc>2 ? atoi(argv[2]) : 20;
  std::mt19937 rng(seed);
  auto rnd=[&](int lo,int hi){ return lo+(int)(rng()%(hi-lo+1)); };
  int verified=0, failed=0;

  for(int i=0;i<count;i++){
    Question q;
    int fam=rnd(0,9);
    if(fam==0){ // Gamma moment
      int n=rnd(3,7), a=rnd(1,2);
      double c=pow(a,n+1);
      q={"Gamma moment",
         std::to_string((long long)c)+" * int_0^inf x^"+std::to_string(n)+
         " e^(-"+std::to_string(a)+"x) dx",
         fact(n),
         deIntegrate([&](double x){return c*pow(x,n)*exp(-a*x);},0,INFINITY)};
    }else if(fam==1){ // King property
      int a=rnd(2,6), k=rnd(1,3);
      q={"King property",
         "int_0^"+std::to_string(2*a)+" e^("+std::to_string(k)+"x)/"+
         "(e^("+std::to_string(k)+"x)+e^("+std::to_string(2*k*a)+"-"+
         std::to_string(k)+"x)) dx",
         a,
         deIntegrate([&](double x){
           return exp(k*x)/(exp(k*x)+exp(k*(2*a-x)));},0,2*a)};
    }else if(fam==2){ // Beta
      int m=rnd(2,6), n=rnd(2,6), c=rnd(2,9);
      long long coeff=c*fact(m+n+1)/(fact(m)*fact(n));
      q={"Beta function",
         std::to_string(coeff)+" * int_0^1 x^"+std::to_string(m)+
         "(1-x)^"+std::to_string(n)+" dx",
         c,
         deIntegrate([&](double x){
           return coeff*pow(x,m)*pow(1-x,n);},0,1)};
    }else if(fam==3){ // Feynman log
      int a=rnd(2,9);
      q={"Feynman parameter",
         "exp(int_0^1 (x^"+std::to_string(a)+"-1)/ln x dx)",
         a+1,
         exp(deIntegrate([&](double x){
           return (pow(x,a)-1)/log(x);},0,1))};
    }else if(fam==4){ // Laplace sin
      int b=rnd(1,5), c=rnd(2,9);
      q={"Laplace (sin)",
         std::to_string(c*(1+b*b))+" * int_0^inf e^-x sin("+
         std::to_string(b)+"x) dx",
         (long long)c*b,
         deIntegrate([&](double x){
           return c*(1+b*b)*exp(-x)*sin(b*x);},0,INFINITY)};
    }else if(fam==5){ // Gaussian
      int a=rnd(1,4), c=rnd(2,12);
      double raw=deIntegrate([&](double x){return exp(-a*x*x);},
                             -INFINITY,INFINITY);
      q={"Gaussian",
         "("+std::to_string(c*a)+"/pi)(int_-inf^inf e^(-"+
         std::to_string(a)+"x^2) dx)^2",
         c, c*a*raw*raw/PI};
    }else if(fam==6){ // Wallis
      int n=rnd(2,5), c=rnd(2,9);
      double binom=(double)fact(2*n)/(fact(n)*fact(n));
      double coeff=c*pow(4,n)/binom;
      q={"Wallis",
         "("+std::to_string(2*coeff)+"/pi) int_0^(pi/2) sin^"+
         std::to_string(2*n)+"x dx",
         c,
         deIntegrate([&](double x){
           return coeff*(2/PI)*pow(sin(x),2*n);},0,PI/2)};
    }else if(fam==7){ // log moment
      int n=rnd(1,5), k=rnd(2,3);
      double c=pow(n+1,k+1);
      q={"Log moment",
         std::to_string((long long)c)+" * int_0^1 x^"+std::to_string(n)+
         " (-ln x)^"+std::to_string(k)+" dx",
         fact(k),
         deIntegrate([&](double x){
           return c*pow(x,n)*pow(-log(x),k);},0,1)};
    }else if(fam==8){ // series / Basel
      int c=rnd(1,6);
      q={"Series (Basel)",
         "("+std::to_string(6*c)+"/pi^2) int_0^1 -ln(1-x)/x dx",
         c,
         6.0*c/(PI*PI)*deIntegrate(
           [](double x){return -log(1-x)/x;},0,1)};
    }else{ // reciprocal substitution
      int k=rnd(1,6), c=rnd(2,9);
      q={"Reciprocal substitution",
         "("+std::to_string(2*c)+"/pi) int_0^inf (ln x+"+
         std::to_string(k)+")/(1+x^2) dx",
         (long long)c*k,
         deIntegrate([&](double x){
           return (2.0*c/PI)*(log(x)+k)/(1+x*x);},0,INFINITY)};
    }
    bool ok=std::fabs(q.numeric-(double)q.answer)<0.02;
    if(ok) verified++; else failed++;
    printf("[%s] %-24s %-58s answer=%lld numeric=%.6f\n",
           ok?"OK  ":"FAIL",q.family.c_str(),q.text.c_str(),
           q.answer,q.numeric);
  }
  printf("\nVerified %d/%d questions (seed %u).\n",verified,count,seed);
  return failed?1:0;
}
