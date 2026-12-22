<Frame name="Thank you slide" w={1920} h={1080} flex="col" p={80} gap={40} bg="#23112B" items="center">
  <Frame name="Hero" w="fill" h="fill" flex="col" gap={16} justify="center" items="center">
    <Text name="Headline" w="fill" textAlign="center" size={216} font="Bebas Neue" weight={400} lineHeight="90%" letterSpacing="4%" color="#FFF7ED">THANK YOU</Text>
    <Text name="Talk title" w="fill" textAlign="center" size={30} font="DM Sans" weight={500} color="#F3E8FF">Designing Calm Interfaces · Design Summit 2027</Text>
  </Frame>
  <Frame name="Contact strip ⇄" w="fill" h="hug" flex="row" p={36} gap={32} rounded={24} bg="#361B42" items="center">
    <Frame name="Speaker block" w="fill" h="hug" flex="row" gap={24} items="center">
      <Ellipse name="Speaker portrait?" w={104} h={104} fills={[linearGradient([['#FDBA74', 0], ['#E11D48', 0.55], ['#6D28D9', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.4]] })]} />
      <Frame name="Speaker details" w="fill" h="hug" flex="col" gap={6}>
        <Text name="Speaker" w="fill" size={32} font="DM Sans" weight={700} color="#FFF7ED">Nadia Okafor</Text>
        <Text name="Role" w="fill" size={22} font="DM Sans" weight={500} color="#F3E8FF">Head of Design · Brightloom Studio</Text>
      </Frame>
    </Frame>
    <Frame name="Contact links" w="fill" h="hug" flex="col" gap={6} items="end">
      <Text name="Email" w="fill" textAlign="right" size={28} font="DM Sans" weight={700} color="#FDBA74">nadia@brightloom.example</Text>
      <Text name="Slides link" w="fill" textAlign="right" size={22} font="DM Sans" weight={500} color="#F3E8FF">Slides &amp; notes · brightloom.example/summit-2027</Text>
    </Frame>
  </Frame>
  <Text name="Sign-off?" w="fill" textAlign="center" size={40} font="Caveat" weight={700} color="#FDBA74">Let&apos;s chat over coffee in the hall!</Text>
</Frame>
